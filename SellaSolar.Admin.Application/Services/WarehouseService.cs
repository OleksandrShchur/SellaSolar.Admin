using Microsoft.EntityFrameworkCore;
using SellaSolar.Admin.Application.Common;
using SellaSolar.Admin.Application.DTOs;
using SellaSolar.Admin.Data.Context;
using SellaSolar.Admin.Data.Entities;
using SellaSolar.Admin.Domain.Constants;

namespace SellaSolar.Admin.Application.Services;

public class WarehouseService
{
    private readonly SellaSolarAdminContext _db;
    private readonly WarehouseSerialService _serials;

    public WarehouseService(SellaSolarAdminContext db, WarehouseSerialService serials)
    {
        _db = db;
        _serials = serials;
    }

    public async Task<IReadOnlyList<WarehouseItemListDto>> GetAllAsync(
        string? category = null,
        string? search = null,
        bool? lowStockOnly = null,
        bool? needsPurchaseOnly = null,
        CancellationToken ct = default)
    {
        var query = _db.WarehouseItems.AsNoTracking().AsQueryable();

        if (!string.IsNullOrWhiteSpace(category))
            query = query.Where(w => w.Category == category);

        if (!string.IsNullOrWhiteSpace(search))
        {
            var term = search.Trim();
            query = query.Where(w =>
                w.Name.Contains(term) ||
                w.Category.Contains(term) ||
                (w.Supplier != null && w.Supplier.Contains(term)) ||
                w.WarehouseUnits.Any(u => u.SerialNumber != null && u.SerialNumber.Contains(term)));
        }

        var openStatuses = new[] { ProjectStatuses.Awaiting, ProjectStatuses.InProgress };

        var items = await query
            .OrderBy(w => w.Name)
            .Select(w => new
            {
                Item = w,
                UsedCount = w.ProjectItems.Count(pi => openStatuses.Contains(pi.Project.Status)),
                Reserved = w.ProjectItems
                    .Where(pi => openStatuses.Contains(pi.Project.Status))
                    .Sum(pi => (decimal?)pi.QuantityFromStock) ?? 0m
            })
            .ToListAsync(ct);

        var warehouseIds = items.Select(x => x.Item.Id).ToList();
        var openLines = await _db.ProjectItems
            .AsNoTracking()
            .Where(pi =>
                pi.WarehouseItemId != null &&
                warehouseIds.Contains(pi.WarehouseItemId.Value) &&
                openStatuses.Contains(pi.Project.Status))
            .Select(pi => new
            {
                WarehouseItemId = pi.WarehouseItemId!.Value,
                pi.QuantityNeeded,
                pi.QuantityFromStock
            })
            .ToListAsync(ct);

        var reservedByWarehouse = openLines
            .GroupBy(x => x.WarehouseItemId)
            .ToDictionary(g => g.Key, g => g.Sum(x => x.QuantityFromStock));

        var mapped = items
            .Select(x =>
            {
                var available = Available(x.Item.QuantityInStock, x.Reserved);
                var totalReserved = reservedByWarehouse.GetValueOrDefault(x.Item.Id);
                var quantityToOrder = openLines
                    .Where(l => l.WarehouseItemId == x.Item.Id)
                    .Sum(l =>
                    {
                        var maxFromStock = x.Item.QuantityInStock - totalReserved + l.QuantityFromStock;
                        return Math.Max(0, l.QuantityNeeded - maxFromStock);
                    });
                return MapList(x.Item, available, x.UsedCount, quantityToOrder);
            })
            .ToList();

        if (lowStockOnly == true)
            mapped = mapped.Where(m => m.IsLowStock).ToList();

        if (needsPurchaseOnly == true)
            mapped = mapped.Where(m => m.QuantityToOrder > 0).ToList();

        return mapped;
    }

    public async Task<IReadOnlyList<NonCatalogPurchaseRequestDto>> GetNonCatalogPurchaseRequestsAsync(
        CancellationToken ct = default)
    {
        var openStatuses = new[] { ProjectStatuses.Awaiting, ProjectStatuses.InProgress };

        // Include legacy outside-catalog lines and catalog lines that still need purchase
        // (e.g. qty 0 items created via «Новий матеріал»).
        var rows = await _db.ProjectItems
            .AsNoTracking()
            .Where(pi =>
                pi.NeedsPurchase &&
                openStatuses.Contains(pi.Project.Status))
            .Select(pi => new
            {
                pi.Id,
                pi.ProjectId,
                ProjectName = pi.Project.Name,
                ProjectStatus = pi.Project.Status,
                Name = pi.WarehouseItem != null ? pi.WarehouseItem.Name : pi.RequestedName!,
                Category = pi.WarehouseItem != null ? pi.WarehouseItem.Category : pi.RequestedCategory!,
                Unit = pi.WarehouseItem != null ? pi.WarehouseItem.Unit : pi.RequestedUnit!,
                pi.QuantityToPurchase,
                pi.WarehouseItemId
            })
            .ToListAsync(ct);

        return rows
            .OrderBy(r => r.Name)
            .ThenBy(r => r.ProjectName)
            .Select(r => new NonCatalogPurchaseRequestDto(
                r.Id,
                r.ProjectId,
                r.ProjectName,
                r.ProjectStatus,
                r.Name,
                r.Category,
                r.Unit,
                r.QuantityToPurchase,
                r.WarehouseItemId))
            .ToList();
    }

    public async Task<IReadOnlyList<string>> GetCategoriesAsync(CancellationToken ct = default) =>
        await _db.WarehouseItems.AsNoTracking()
            .Select(w => w.Category)
            .Distinct()
            .OrderBy(c => c)
            .ToListAsync(ct);

    public async Task<WarehouseItemDetailDto?> GetByIdAsync(int id, CancellationToken ct = default)
    {
        var item = await _db.WarehouseItems
            .AsNoTracking()
            .Include(w => w.ProjectItems).ThenInclude(pi => pi.Project)
            .Include(w => w.WarehouseStockLots)
            .FirstOrDefaultAsync(w => w.Id == id, ct);

        if (item is null)
            return null;

        var reserved = item.ProjectItems
            .Where(pi => ProjectStatuses.IsOpen(pi.Project.Status))
            .Sum(pi => pi.QuantityFromStock);

        var lotIds = item.WarehouseStockLots.Select(l => l.Id).ToList();
        var reservedByLot = await GetLotReservedOpenAsync(lotIds, excludeProjectItemId: null, ct);
        var projectsByLot = await GetLotOpenProjectsAsync(lotIds, ct);
        var units = item.TrackSerialNumber
            ? await _serials.MapUnitsAsync(id, ct)
            : Array.Empty<WarehouseUnitDto>();

        return MapDetail(item, Available(item.QuantityInStock, reserved), reserved, reservedByLot, projectsByLot, units);
    }

    public async Task<IReadOnlyList<WarehouseStockLotDto>> GetLotsAsync(int warehouseItemId, CancellationToken ct = default)
    {
        var exists = await _db.WarehouseItems.AnyAsync(w => w.Id == warehouseItemId, ct);
        if (!exists)
            throw new NotFoundException($"Warehouse item {warehouseItemId} was not found.");

        var lots = await _db.WarehouseStockLots
            .AsNoTracking()
            .Where(l => l.WarehouseItemId == warehouseItemId)
            .OrderByDescending(l => l.ReceivedAt)
            .ThenByDescending(l => l.Id)
            .ToListAsync(ct);

        var lotIds = lots.Select(l => l.Id).ToList();
        var reservedByLot = await GetLotReservedOpenAsync(lotIds, excludeProjectItemId: null, ct);
        var projectsByLot = await GetLotOpenProjectsAsync(lotIds, ct);
        return lots
            .Select(l => MapLot(
                l,
                reservedByLot.GetValueOrDefault(l.Id),
                projectsByLot.GetValueOrDefault(l.Id) ?? Array.Empty<WarehouseLotProjectUsageDto>()))
            .ToList();
    }

    public async Task<WarehouseItemDetailDto> CreateAsync(CreateWarehouseItemRequest request, CancellationToken ct = default)
    {
        ValidateCatalog(request.Name, request.Category, request.Unit, request.Supplier, request.Notes);
        var currency = RequireCurrency(request.Currency);
        WarehouseSerialService.ValidateCatalogFlags(
            request.TrackSerialNumber,
            request.HasManufacturerWarranty,
            request.HasManufacturerWarranty ? request.WarrantyYears : null);
        if (request.QuantityInStock < 0)
            throw new ValidationException("Кількість на складі не може бути від’ємною.");
        if (request.TrackSerialNumber)
            WarehouseSerialService.RequireWholeQuantity(request.QuantityInStock, "Кількість на складі");
        WarehouseSerialService.ValidateTrackedQuantityLimit(
            request.TrackSerialNumber,
            request.HasManufacturerWarranty,
            request.QuantityInStock);
        if (request.Price is < 0)
            throw new ValidationException("Закупівельна ціна не може бути від’ємною.");
        if (request.UnitSellPrice is < 0)
            throw new ValidationException("Ціна продажу не може бути від’ємною.");
        if (request.QuantityInStock > 0 && request.UnitSellPrice is null)
            throw new ValidationException("Ціна продажу обов’язкова при додаванні на склад.");
        if (request.UnitSellPrice is not null && request.UnitSellPrice < (request.Price ?? 0m))
            throw new ValidationException("Ціна продажу не може бути нижчою за закупівельну.");

        var supplier = string.IsNullOrWhiteSpace(request.Supplier) ? null : request.Supplier.Trim();
        var entity = new WarehouseItem
        {
            Name = request.Name.Trim(),
            Category = request.Category.Trim(),
            Unit = request.Unit.Trim(),
            QuantityInStock = request.QuantityInStock,
            Price = request.Price,
            Supplier = supplier,
            Notes = request.Notes,
            LowStockThreshold = request.LowStockThreshold,
            Currency = currency,
            TrackSerialNumber = request.TrackSerialNumber,
            HasManufacturerWarranty = request.HasManufacturerWarranty,
            WarrantyYears = request.HasManufacturerWarranty ? request.WarrantyYears : null
        };

        _db.WarehouseItems.Add(entity);

        WarehouseStockLot? initialLot = null;
        if (request.QuantityInStock > 0)
        {
            initialLot = new WarehouseStockLot
            {
                WarehouseItem = entity,
                UnitCost = request.Price ?? 0m,
                UnitSellPrice = request.UnitSellPrice,
                QuantityOnHand = request.QuantityInStock,
                QuantityReceived = request.QuantityInStock,
                ReceivedAt = DateTime.UtcNow,
                Supplier = supplier,
                Notes = "Початкове додавання на склад",
                CreatedAt = DateTime.UtcNow
            };
            _db.WarehouseStockLots.Add(initialLot);
        }

        await _db.SaveChangesAsync(ct);

        if (initialLot is not null)
        {
            await _serials.CreateUnitsForLotAsync(entity, initialLot, request.SerialNumbers, ct);
            await _db.SaveChangesAsync(ct);
        }

        return (await GetByIdAsync(entity.Id, ct))!;
    }

    public async Task<WarehouseItemDetailDto> UpdateAsync(int id, UpdateWarehouseItemRequest request, CancellationToken ct = default)
    {
        ValidateCatalog(request.Name, request.Category, request.Unit, request.Supplier, request.Notes);
        var currency = RequireCurrency(request.Currency);
        WarehouseSerialService.ValidateCatalogFlags(
            request.TrackSerialNumber,
            request.HasManufacturerWarranty,
            request.HasManufacturerWarranty ? request.WarrantyYears : null);

        var entity = await _db.WarehouseItems.FirstOrDefaultAsync(w => w.Id == id, ct)
            ?? throw new NotFoundException($"Warehouse item {id} was not found.");

        var wasTracking = entity.TrackSerialNumber;
        entity.Name = request.Name.Trim();
        entity.Category = request.Category.Trim();
        entity.Unit = request.Unit.Trim();
        entity.Currency = currency;
        entity.Supplier = string.IsNullOrWhiteSpace(request.Supplier) ? null : request.Supplier.Trim();
        entity.Notes = request.Notes;
        entity.LowStockThreshold = request.LowStockThreshold;
        entity.TrackSerialNumber = request.TrackSerialNumber;
        entity.HasManufacturerWarranty = request.HasManufacturerWarranty;
        entity.WarrantyYears = request.HasManufacturerWarranty ? request.WarrantyYears : null;

        if (wasTracking && !request.TrackSerialNumber)
            await _serials.DisableTrackingAsync(entity, ct);

        await _db.SaveChangesAsync(ct);

        if (!wasTracking && request.TrackSerialNumber)
            await _serials.EnsureUnitsForItemAsync(entity, ct);

        return (await GetByIdAsync(id, ct))!;
    }

    /// <summary>
    /// Creates a stock lot and increases QuantityInStock. Returns detail and the new lot id
    /// (caller may optionally allocate the lot to a project line).
    /// </summary>
    public async Task<(WarehouseItemDetailDto Detail, int NewLotId)> ReceiveAsync(
        int warehouseItemId,
        ReceiveWarehouseStockRequest request,
        CancellationToken ct = default)
    {
        if (request.Quantity <= 0)
            throw new ValidationException("Кількість додавання на склад повинна бути більшою за нуль.");
        if (request.UnitCost < 0)
            throw new ValidationException("Закупівельна ціна не може бути від’ємною.");
        if (request.UnitSellPrice < 0)
            throw new ValidationException("Ціна продажу не може бути від’ємною.");
        if (request.UnitSellPrice < request.UnitCost)
            throw new ValidationException("Ціна продажу не може бути нижчою за закупівельну.");

        var hasAllocateId = request.AllocateToProjectItemId is > 0;
        var hasAllocateQty = request.AllocateQuantity is > 0;
        if (hasAllocateId != hasAllocateQty)
            throw new ValidationException(
                "Для розподілу вкажіть і позицію проекту (allocateToProjectItemId), і кількість (allocateQuantity).");

        var entity = await _db.WarehouseItems.FirstOrDefaultAsync(w => w.Id == warehouseItemId, ct)
            ?? throw new NotFoundException($"Warehouse item {warehouseItemId} was not found.");

        if (string.IsNullOrWhiteSpace(entity.Currency))
            throw new ValidationException("Спочатку вкажіть валюту позиції складу.");
        if (entity.TrackSerialNumber)
            WarehouseSerialService.RequireWholeQuantity(request.Quantity, "Кількість");
        WarehouseSerialService.ValidateTrackedQuantityLimit(
            entity.TrackSerialNumber,
            entity.HasManufacturerWarranty,
            request.Quantity);

        var supplier = string.IsNullOrWhiteSpace(request.Supplier) ? null : request.Supplier.Trim();
        var receivedAt = request.ReceivedAt?.ToUniversalTime() ?? DateTime.UtcNow;

        var lot = new WarehouseStockLot
        {
            WarehouseItemId = entity.Id,
            UnitCost = request.UnitCost,
            UnitSellPrice = request.UnitSellPrice,
            QuantityOnHand = request.Quantity,
            QuantityReceived = request.Quantity,
            ReceivedAt = receivedAt,
            Supplier = supplier,
            Notes = string.IsNullOrWhiteSpace(request.Notes) ? null : request.Notes.Trim(),
            CreatedAt = DateTime.UtcNow
        };

        _db.WarehouseStockLots.Add(lot);
        entity.QuantityInStock += request.Quantity;
        entity.Price = request.UnitCost;
        if (supplier is not null)
            entity.Supplier = supplier;

        await _db.SaveChangesAsync(ct);

        await _serials.CreateUnitsForLotAsync(entity, lot, request.SerialNumbers, ct);
        await _db.SaveChangesAsync(ct);

        return ((await GetByIdAsync(warehouseItemId, ct))!, lot.Id);
    }

    public async Task<WarehouseItemDetailDto> UpdateUnitSerialAsync(
        int warehouseItemId,
        int unitId,
        UpdateWarehouseUnitSerialRequest request,
        CancellationToken ct = default)
    {
        await _serials.UpdateUnitSerialAsync(warehouseItemId, unitId, request.SerialNumber, ct);
        return (await GetByIdAsync(warehouseItemId, ct))!;
    }

    public async Task DeleteAsync(int id, CancellationToken ct = default)
    {
        var entity = await _db.WarehouseItems
            .Include(w => w.ProjectItems)
            .Include(w => w.WarehouseStockLots)
            .FirstOrDefaultAsync(w => w.Id == id, ct)
            ?? throw new NotFoundException($"Warehouse item {id} was not found.");

        if (entity.ProjectItems.Count > 0)
            throw new ConflictException("Неможливо видалити позицію складу, яка використовується в проектах.");

        if (entity.WarehouseStockLots.Any(l => l.QuantityOnHand > 0))
            throw new ConflictException("Неможливо видалити позицію складу з наявними партіями. Спочатку спишіть залишок.");

        await _serials.DeleteUnitsForItemAsync(id, ct);

        if (entity.WarehouseStockLots.Count > 0)
            _db.WarehouseStockLots.RemoveRange(entity.WarehouseStockLots);

        _db.WarehouseItems.Remove(entity);
        await _db.SaveChangesAsync(ct);
    }

    /// <summary>
    /// Sets the customer sell price on an existing lot and refreshes
    /// <see cref="ProjectItem.SellFromStock"/> for lines that allocate from it.
    /// </summary>
    public async Task<WarehouseItemDetailDto> UpdateLotAsync(
        int warehouseItemId,
        int lotId,
        UpdateWarehouseStockLotRequest request,
        CancellationToken ct = default)
    {
        if (request.UnitSellPrice < 0)
            throw new ValidationException("Ціна продажу не може бути від’ємною.");

        var exists = await _db.WarehouseItems.AnyAsync(w => w.Id == warehouseItemId, ct);
        if (!exists)
            throw new NotFoundException($"Warehouse item {warehouseItemId} was not found.");

        var lot = await _db.WarehouseStockLots
            .FirstOrDefaultAsync(l => l.Id == lotId && l.WarehouseItemId == warehouseItemId, ct)
            ?? throw new NotFoundException($"Lot {lotId} was not found.");

        if (request.UnitSellPrice < lot.UnitCost)
            throw new ValidationException("Ціна продажу не може бути нижчою за закупівельну.");

        lot.UnitSellPrice = request.UnitSellPrice;

        var affectedItems = await _db.ProjectItems
            .Include(pi => pi.ProjectItemLotAllocations)
                .ThenInclude(a => a.WarehouseStockLot)
            .Where(pi => pi.ProjectItemLotAllocations.Any(a => a.WarehouseStockLotId == lotId))
            .ToListAsync(ct);

        foreach (var item in affectedItems)
            RefreshSellFromStock(item);

        await _db.SaveChangesAsync(ct);
        return (await GetByIdAsync(warehouseItemId, ct))!;
    }

    /// <summary>
    /// Deletes a stock lot when it is not allocated by any open project.
    /// Completed-project allocation rows are removed so the FK allows delete;
    /// <see cref="ProjectItem.CostFromStock"/> / <see cref="ProjectItem.SellFromStock"/> snapshots are kept.
    /// </summary>
    public async Task<WarehouseItemDetailDto> DeleteLotAsync(
        int warehouseItemId,
        int lotId,
        CancellationToken ct = default)
    {
        var entity = await _db.WarehouseItems
            .Include(w => w.WarehouseStockLots)
            .FirstOrDefaultAsync(w => w.Id == warehouseItemId, ct)
            ?? throw new NotFoundException($"Warehouse item {warehouseItemId} was not found.");

        var lot = entity.WarehouseStockLots.FirstOrDefault(l => l.Id == lotId)
            ?? throw new NotFoundException($"Lot {lotId} was not found.");

        var openProjects = await GetLotOpenProjectsAsync([lotId], ct);
        if (openProjects.GetValueOrDefault(lotId) is { Count: > 0 })
            throw new ConflictException(
                "Неможливо видалити партію, яка використовується в відкритих проектах.");

        // Historical allocations (e.g. Completed) still reference the lot via FK.
        var leftoverAllocations = await _db.ProjectItemLotAllocations
            .Where(a => a.WarehouseStockLotId == lotId)
            .ToListAsync(ct);
        if (leftoverAllocations.Count > 0)
            _db.ProjectItemLotAllocations.RemoveRange(leftoverAllocations);

        await _serials.DeleteUnitsForLotAsync(lotId, ct);

        entity.QuantityInStock = Math.Max(0, entity.QuantityInStock - lot.QuantityOnHand);
        _db.WarehouseStockLots.Remove(lot);
        await _db.SaveChangesAsync(ct);

        return (await GetByIdAsync(warehouseItemId, ct))!;
    }

    internal async Task<Dictionary<int, decimal>> GetLotReservedOpenAsync(
        IReadOnlyCollection<int> lotIds,
        int? excludeProjectItemId,
        CancellationToken ct)
    {
        if (lotIds.Count == 0)
            return new Dictionary<int, decimal>();

        var query = _db.ProjectItemLotAllocations
            .AsNoTracking()
            .Where(a =>
                lotIds.Contains(a.WarehouseStockLotId) &&
                (a.ProjectItem.Project.Status == ProjectStatuses.Awaiting ||
                 a.ProjectItem.Project.Status == ProjectStatuses.InProgress));

        if (excludeProjectItemId is not null)
            query = query.Where(a => a.ProjectItemId != excludeProjectItemId.Value);

        return await query
            .GroupBy(a => a.WarehouseStockLotId)
            .Select(g => new { LotId = g.Key, Reserved = g.Sum(x => x.Quantity) })
            .ToDictionaryAsync(x => x.LotId, x => x.Reserved, ct);
    }

    private async Task<Dictionary<int, IReadOnlyList<WarehouseLotProjectUsageDto>>> GetLotOpenProjectsAsync(
        IReadOnlyCollection<int> lotIds,
        CancellationToken ct)
    {
        if (lotIds.Count == 0)
            return new Dictionary<int, IReadOnlyList<WarehouseLotProjectUsageDto>>();

        var rows = await _db.ProjectItemLotAllocations
            .AsNoTracking()
            .Where(a =>
                lotIds.Contains(a.WarehouseStockLotId) &&
                (a.ProjectItem.Project.Status == ProjectStatuses.Awaiting ||
                 a.ProjectItem.Project.Status == ProjectStatuses.InProgress))
            .Select(a => new
            {
                a.WarehouseStockLotId,
                a.Quantity,
                a.ProjectItem.ProjectId,
                ProjectName = a.ProjectItem.Project.Name,
                ProjectStatus = a.ProjectItem.Project.Status
            })
            .ToListAsync(ct);

        return rows
            .GroupBy(r => r.WarehouseStockLotId)
            .ToDictionary(
                g => g.Key,
                g => (IReadOnlyList<WarehouseLotProjectUsageDto>)g
                    .GroupBy(x => x.ProjectId)
                    .Select(p => new WarehouseLotProjectUsageDto(
                        p.Key,
                        p.First().ProjectName,
                        p.First().ProjectStatus,
                        p.Sum(x => x.Quantity)))
                    .OrderBy(p => p.ProjectName)
                    .ToList());
    }

    private static void ValidateCatalog(
        string name,
        string category,
        string unit,
        string? supplier,
        string? notes)
    {
        if (string.IsNullOrWhiteSpace(name))
            throw new ValidationException("Назва обов’язкова.");
        if (name.Length > 200)
            throw new ValidationException("Назва не може перевищувати 200 символів.");
        if (string.IsNullOrWhiteSpace(category))
            throw new ValidationException("Категорія обов’язкова.");
        if (category.Length > 100)
            throw new ValidationException("Категорія не може перевищувати 100 символів.");
        if (string.IsNullOrWhiteSpace(unit))
            throw new ValidationException("Одиниця виміру обов’язкова.");
        if (unit.Length > 50)
            throw new ValidationException("Одиниця виміру не може перевищувати 50 символів.");
        if (supplier?.Length > 200)
            throw new ValidationException("Постачальник не може перевищувати 200 символів.");
        if (notes?.Length > 2000)
            throw new ValidationException("Примітки не можуть перевищувати 2000 символів.");
    }

    internal static string RequireCurrency(string? currency)
    {
        if (!Currencies.IsSupported(currency))
            throw new ValidationException("Валюта обов’язкова. Дозволені: гривня (UAH), долар (USD), євро (EUR).");
        return Currencies.Normalize(currency!);
    }

    private static decimal Available(decimal onHand, decimal reserved) =>
        Math.Max(0, onHand - reserved);

    private static bool IsLowStock(WarehouseItem item, decimal quantityAvailable) =>
        item.LowStockThreshold is not null && quantityAvailable <= item.LowStockThreshold;

    private static WarehouseItemListDto MapList(
        WarehouseItem item,
        decimal quantityAvailable,
        int usedCount,
        decimal quantityToOrder) =>
        new(
            item.Id,
            item.Name,
            item.Category,
            item.Unit,
            item.QuantityInStock,
            quantityAvailable,
            item.Supplier,
            item.Notes,
            item.LowStockThreshold,
            item.Currency,
            IsLowStock(item, quantityAvailable),
            usedCount,
            quantityToOrder,
            item.TrackSerialNumber,
            item.HasManufacturerWarranty,
            item.WarrantyYears);

    /// <summary>
    /// Recomputes SellFromStock from loaded allocations + lots.
    /// Null when there are no allocations or any allocated lot lacks UnitSellPrice.
    /// </summary>
    internal static void RefreshSellFromStock(ProjectItem item)
    {
        var allocations = item.ProjectItemLotAllocations;
        if (allocations is null || allocations.Count == 0)
        {
            item.SellFromStock = null;
            return;
        }

        decimal total = 0;
        var any = false;
        foreach (var a in allocations)
        {
            if (a.Quantity <= 0)
                continue;
            if (a.WarehouseStockLot is null)
                return;
            if (a.WarehouseStockLot.UnitSellPrice is null)
            {
                item.SellFromStock = null;
                return;
            }

            any = true;
            total += a.Quantity * a.WarehouseStockLot.UnitSellPrice.Value;
        }

        item.SellFromStock = any ? total : null;
    }

    private static WarehouseStockLotDto MapLot(
        WarehouseStockLot lot,
        decimal reserved,
        IReadOnlyList<WarehouseLotProjectUsageDto> usedInProjects) =>
        new(
            lot.Id,
            lot.UnitCost,
            lot.UnitSellPrice,
            lot.QuantityOnHand,
            reserved,
            Math.Max(0, lot.QuantityOnHand - reserved),
            lot.ReceivedAt,
            lot.Supplier,
            lot.Notes,
            usedInProjects);

    private static WarehouseItemDetailDto MapDetail(
        WarehouseItem item,
        decimal quantityAvailable,
        decimal reserved,
        IReadOnlyDictionary<int, decimal> reservedByLot,
        IReadOnlyDictionary<int, IReadOnlyList<WarehouseLotProjectUsageDto>> projectsByLot,
        IReadOnlyList<WarehouseUnitDto> units) =>
        new(
            item.Id,
            item.Name,
            item.Category,
            item.Unit,
            item.QuantityInStock,
            quantityAvailable,
            item.Supplier,
            item.Notes,
            item.LowStockThreshold,
            item.Currency,
            IsLowStock(item, quantityAvailable),
            item.WarehouseStockLots
                .OrderByDescending(l => l.ReceivedAt)
                .ThenByDescending(l => l.Id)
                .Select(l => MapLot(
                    l,
                    reservedByLot.GetValueOrDefault(l.Id),
                    projectsByLot.GetValueOrDefault(l.Id) ?? Array.Empty<WarehouseLotProjectUsageDto>()))
                .ToList(),
            item.ProjectItems
                .Where(pi => ProjectStatuses.IsOpen(pi.Project.Status))
                .OrderBy(pi => pi.Project.Name)
                .Select(pi =>
                {
                    var maxFromStock = Available(
                        item.QuantityInStock,
                        reserved - pi.QuantityFromStock);
                    return new WarehouseItemProjectUsageDto(
                        pi.ProjectId,
                        pi.Project.Name,
                        pi.Project.Status,
                        pi.QuantityNeeded,
                        pi.QuantityFromStock,
                        NeedsPurchase: pi.QuantityNeeded > maxFromStock);
                })
                .ToList(),
            item.TrackSerialNumber,
            item.HasManufacturerWarranty,
            item.WarrantyYears,
            units);
}

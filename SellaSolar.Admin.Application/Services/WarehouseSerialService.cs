using Microsoft.EntityFrameworkCore;
using SellaSolar.Admin.Application.Common;
using SellaSolar.Admin.Application.DTOs;
using SellaSolar.Admin.Data.Context;
using SellaSolar.Admin.Data.Entities;
using SellaSolar.Admin.Domain.Constants;

namespace SellaSolar.Admin.Application.Services;

public class WarehouseSerialService
{
    public const int MaxSerialLength = 100;
    public const int MinWarrantyYears = 1;
    public const int MaxWarrantyYears = 50;
    public const int MaxTrackedQuantityPerAdd = 10;

    private readonly SellaSolarAdminContext _db;

    public WarehouseSerialService(SellaSolarAdminContext db)
    {
        _db = db;
    }

    public static void ValidateCatalogFlags(
        bool trackSerialNumber,
        bool hasManufacturerWarranty,
        int? warrantyYears)
    {
        if (hasManufacturerWarranty)
        {
            if (warrantyYears is null)
                throw new ValidationException("Вкажіть кількість років гарантії виробника.");
            if (warrantyYears < MinWarrantyYears || warrantyYears > MaxWarrantyYears)
                throw new ValidationException($"Гарантія виробника має бути від {MinWarrantyYears} до {MaxWarrantyYears} років.");
        }
        else if (warrantyYears is not null)
        {
            throw new ValidationException("Роки гарантії можна вказати лише якщо увімкнено гарантію виробника.");
        }

        if (trackSerialNumber)
        {
            // Quantity integer checks happen at receive/create when stock is added.
        }
    }

    public static void RequireWholeQuantity(decimal quantity, string fieldLabel)
    {
        if (quantity != decimal.Truncate(quantity))
            throw new ValidationException($"{fieldLabel} для позиції з серійним номером має бути цілим числом.");
    }

    public static void ValidateTrackedQuantityLimit(
        bool trackSerialNumber,
        bool hasManufacturerWarranty,
        decimal quantity)
    {
        if ((trackSerialNumber || hasManufacturerWarranty) && quantity > MaxTrackedQuantityPerAdd)
            throw new ValidationException(
                $"Для позицій із серійним номером або гарантією виробника можна додати не більше {MaxTrackedQuantityPerAdd} одиниць за раз.");
    }

    public static string? NormalizeSerial(string? serial)
    {
        if (string.IsNullOrWhiteSpace(serial))
            return null;

        var value = serial.Trim();
        if (value.Length > MaxSerialLength)
            throw new ValidationException($"Серійний номер не може перевищувати {MaxSerialLength} символів.");
        return value;
    }

    public async Task EnsureSerialsAvailableAsync(
        IReadOnlyList<string?> serials,
        int? excludeUnitId,
        CancellationToken ct)
    {
        var normalized = serials
            .Select(NormalizeSerial)
            .Where(s => s is not null)
            .Cast<string>()
            .ToList();

        var duplicate = normalized
            .GroupBy(s => s, StringComparer.OrdinalIgnoreCase)
            .FirstOrDefault(g => g.Count() > 1);
        if (duplicate is not null)
            throw new ValidationException($"Серійний номер «{duplicate.Key}» вказано більше одного разу.");

        if (normalized.Count == 0)
            return;

        var taken = await _db.WarehouseUnits
            .AsNoTracking()
            .Where(u =>
                u.SerialNumber != null &&
                (excludeUnitId == null || u.Id != excludeUnitId.Value))
            .Select(u => u.SerialNumber!)
            .ToListAsync(ct);

        var clash = normalized.FirstOrDefault(s =>
            taken.Any(existing => string.Equals(existing, s, StringComparison.OrdinalIgnoreCase)));
        if (clash is not null)
            throw new ValidationException($"Серійний номер «{clash}» уже використовується.");
    }

    public async Task CreateUnitsForLotAsync(
        WarehouseItem item,
        WarehouseStockLot lot,
        IReadOnlyList<string?>? serialNumbers,
        CancellationToken ct)
    {
        if (!item.TrackSerialNumber)
            return;

        RequireWholeQuantity(lot.QuantityReceived, "Кількість");
        var count = (int)lot.QuantityReceived;
        var serials = NormalizeSerialList(serialNumbers, count);
        await EnsureSerialsAvailableAsync(serials, excludeUnitId: null, ct);

        var now = DateTime.UtcNow;
        for (var i = 0; i < count; i++)
        {
            _db.WarehouseUnits.Add(new WarehouseUnit
            {
                WarehouseItemId = item.Id,
                WarehouseStockLotId = lot.Id,
                SerialNumber = serials[i],
                CreatedAt = now,
                UpdatedAt = now
            });
        }
    }

    public async Task EnsureUnitsForItemAsync(WarehouseItem item, CancellationToken ct)
    {
        if (!item.TrackSerialNumber)
            return;

        var lots = await _db.WarehouseStockLots
            .Where(l => l.WarehouseItemId == item.Id)
            .ToListAsync(ct);

        var now = DateTime.UtcNow;
        foreach (var lot in lots)
        {
            RequireWholeQuantity(lot.QuantityReceived, "Кількість партії");
            var target = (int)lot.QuantityReceived;
            var existing = await _db.WarehouseUnits.CountAsync(
                u => u.WarehouseStockLotId == lot.Id,
                ct);
            for (var i = existing; i < target; i++)
            {
                _db.WarehouseUnits.Add(new WarehouseUnit
                {
                    WarehouseItemId = item.Id,
                    WarehouseStockLotId = lot.Id,
                    CreatedAt = now,
                    UpdatedAt = now
                });
            }
        }

        await _db.SaveChangesAsync(ct);
        await AssignCompletedProjectUnitsAsync(item.Id, ct);
        await SyncOpenProjectUnitsForItemAsync(item.Id, ct);
    }

    public async Task DisableTrackingAsync(WarehouseItem item, CancellationToken ct)
    {
        var units = await _db.WarehouseUnits
            .Where(u => u.WarehouseItemId == item.Id)
            .ToListAsync(ct);

        if (units.Any(u => u.ProjectItemId is not null))
            throw new ConflictException(
                "Неможливо вимкнути серійний номер: є одиниці, призначені на проекти.");

        if (units.Any(u => !string.IsNullOrWhiteSpace(u.SerialNumber)))
            throw new ConflictException(
                "Неможливо вимкнути серійний номер: спочатку очистіть збережені серійні номери.");

        if (units.Count > 0)
            _db.WarehouseUnits.RemoveRange(units);
    }

    public async Task DeleteUnitsForLotAsync(int lotId, CancellationToken ct)
    {
        var units = await _db.WarehouseUnits
            .Where(u => u.WarehouseStockLotId == lotId)
            .ToListAsync(ct);

        var assigned = units.Where(u => u.ProjectItemId is not null).ToList();
        foreach (var unit in assigned)
            unit.WarehouseStockLotId = null;

        var free = units.Where(u => u.ProjectItemId is null).ToList();
        if (free.Count > 0)
            _db.WarehouseUnits.RemoveRange(free);
    }

    public async Task DeleteUnitsForItemAsync(int warehouseItemId, CancellationToken ct)
    {
        var units = await _db.WarehouseUnits
            .Where(u => u.WarehouseItemId == warehouseItemId)
            .ToListAsync(ct);
        if (units.Count > 0)
            _db.WarehouseUnits.RemoveRange(units);
    }

    public async Task UnassignProjectItemUnitsAsync(int projectItemId, CancellationToken ct)
    {
        var units = await _db.WarehouseUnits
            .Where(u => u.ProjectItemId == projectItemId)
            .ToListAsync(ct);
        var now = DateTime.UtcNow;
        foreach (var unit in units)
        {
            unit.ProjectItemId = null;
            unit.UpdatedAt = now;
        }
    }

    public async Task SyncProjectItemUnitsAsync(ProjectItem item, CancellationToken ct)
    {
        if (item.WarehouseItemId is null)
            return;

        var warehouseItem = item.WarehouseItem
            ?? await _db.WarehouseItems.FirstOrDefaultAsync(w => w.Id == item.WarehouseItemId.Value, ct);
        if (warehouseItem is null || !warehouseItem.TrackSerialNumber)
            return;

        await EnsureUnitsForItemWithoutSaveAsync(warehouseItem, ct);

        var allocations = item.ProjectItemLotAllocations?.ToList()
            ?? await _db.ProjectItemLotAllocations.Where(a => a.ProjectItemId == item.Id).ToListAsync(ct);

        var allocatedByLot = allocations
            .GroupBy(a => a.WarehouseStockLotId)
            .ToDictionary(g => g.Key, g => (int)decimal.Truncate(g.Sum(x => x.Quantity)));

        var assigned = await _db.WarehouseUnits
            .Where(u => u.ProjectItemId == item.Id)
            .ToListAsync(ct);

        var now = DateTime.UtcNow;

        foreach (var unit in assigned)
        {
            var lotId = unit.WarehouseStockLotId;
            if (lotId is null || !allocatedByLot.ContainsKey(lotId.Value))
            {
                unit.ProjectItemId = null;
                unit.UpdatedAt = now;
            }
        }

        assigned = assigned.Where(u => u.ProjectItemId == item.Id).ToList();

        foreach (var (lotId, needed) in allocatedByLot)
        {
            var onLot = assigned.Where(u => u.WarehouseStockLotId == lotId).ToList();
            if (onLot.Count > needed)
            {
                foreach (var extra in onLot.Skip(needed))
                {
                    extra.ProjectItemId = null;
                    extra.UpdatedAt = now;
                }
            }
            else if (onLot.Count < needed)
            {
                var take = needed - onLot.Count;
                var free = await _db.WarehouseUnits
                    .Where(u =>
                        u.WarehouseItemId == warehouseItem.Id &&
                        u.WarehouseStockLotId == lotId &&
                        u.ProjectItemId == null)
                    .OrderBy(u => u.Id)
                    .Take(take)
                    .ToListAsync(ct);

                foreach (var unit in free)
                {
                    unit.ProjectItemId = item.Id;
                    unit.UpdatedAt = now;
                }
            }
        }
    }

    public async Task UpdateUnitSerialAsync(
        int warehouseItemId,
        int unitId,
        string? serialNumber,
        CancellationToken ct)
    {
        var item = await _db.WarehouseItems.FirstOrDefaultAsync(w => w.Id == warehouseItemId, ct)
            ?? throw new NotFoundException($"Warehouse item {warehouseItemId} was not found.");

        if (!item.TrackSerialNumber)
            throw new ValidationException("Ця позиція складу не відстежує серійні номери.");

        var unit = await _db.WarehouseUnits
            .FirstOrDefaultAsync(u => u.Id == unitId && u.WarehouseItemId == warehouseItemId, ct)
            ?? throw new NotFoundException($"Warehouse unit {unitId} was not found.");

        var serial = NormalizeSerial(serialNumber);
        if (!string.IsNullOrWhiteSpace(unit.SerialNumber) && serial is null)
            throw new ValidationException("Встановлений серійний номер не можна очистити. Вкажіть новий номер або скасуйте зміни.");

        await EnsureSerialsAvailableAsync([serial], unit.Id, ct);
        unit.SerialNumber = serial;
        unit.UpdatedAt = DateTime.UtcNow;
        await _db.SaveChangesAsync(ct);
    }

    public async Task SetProjectItemSerialsAsync(
        int projectId,
        int projectItemId,
        SetProjectItemSerialsRequest request,
        CancellationToken ct)
    {
        var item = await _db.ProjectItems
            .Include(pi => pi.WarehouseItem)
            .Include(pi => pi.Project)
            .Include(pi => pi.ProjectItemLotAllocations)
            .FirstOrDefaultAsync(pi => pi.Id == projectItemId && pi.ProjectId == projectId, ct)
            ?? throw new NotFoundException($"Project item {projectItemId} was not found.");

        if (item.WarehouseItem is null || !item.WarehouseItem.TrackSerialNumber)
            throw new ValidationException("Серійні номери доступні лише для позицій з відстеженням серійного номера.");

        if (item.Project.Status == ProjectStatuses.Completed)
            throw new ConflictException("На завершеному проекті серійні номери змінювати не можна. Спочатку поверніть проект у роботу.");

        var inputs = request.Units ?? Array.Empty<ProjectItemSerialInput>();
        if (inputs.GroupBy(u => u.UnitId).Any(g => g.Count() > 1))
            throw new ValidationException("Кожну одиницю можна вказати лише один раз.");

        var allocatedQty = (int)decimal.Truncate(item.ProjectItemLotAllocations.Sum(a => a.Quantity));
        if (inputs.Count > allocatedQty)
            throw new ValidationException(
                $"Кількість серійних одиниць ({inputs.Count}) перевищує розподілену кількість ({allocatedQty}).");

        var allocatedLotIds = item.ProjectItemLotAllocations.Select(a => a.WarehouseStockLotId).ToHashSet();
        var unitIds = inputs.Select(u => u.UnitId).ToList();
        var units = await _db.WarehouseUnits
            .Where(u => unitIds.Contains(u.Id))
            .ToListAsync(ct);

        if (units.Count != unitIds.Count)
            throw new NotFoundException("Одну або кілька серійних одиниць не знайдено.");

        foreach (var unit in units)
        {
            if (unit.WarehouseItemId != item.WarehouseItemId)
                throw new ValidationException("Одиниця не належить до цієї позиції складу.");
            if (unit.ProjectItemId is not null && unit.ProjectItemId != item.Id)
                throw new ConflictException("Одиниця вже призначена на інший проект.");
            if (unit.WarehouseStockLotId is not null && !allocatedLotIds.Contains(unit.WarehouseStockLotId.Value))
                throw new ValidationException("Одиниця не належить до розподіленої партії цього матеріалу.");
        }

        var normalizedInputs = inputs
            .Select(i => (i.UnitId, Serial: NormalizeSerial(i.SerialNumber)))
            .ToList();
        var duplicate = normalizedInputs
            .Where(i => i.Serial is not null)
            .GroupBy(i => i.Serial!, StringComparer.OrdinalIgnoreCase)
            .FirstOrDefault(g => g.Count() > 1);
        if (duplicate is not null)
            throw new ValidationException($"Серійний номер «{duplicate.Key}» вказано більше одного разу.");

        foreach (var input in normalizedInputs)
        {
            if (input.Serial is null)
                continue;
            var clash = await _db.WarehouseUnits.AnyAsync(
                u => u.Id != input.UnitId &&
                     u.SerialNumber != null &&
                     u.SerialNumber.ToLower() == input.Serial.ToLower(),
                ct);
            if (clash)
                throw new ValidationException($"Серійний номер «{input.Serial}» уже використовується.");
        }

        var now = DateTime.UtcNow;
        var currentlyAssigned = await _db.WarehouseUnits
            .Where(u => u.ProjectItemId == item.Id)
            .ToListAsync(ct);

        foreach (var unit in currentlyAssigned.Where(u => !unitIds.Contains(u.Id)))
        {
            unit.ProjectItemId = null;
            unit.UpdatedAt = now;
        }

        foreach (var input in inputs)
        {
            var unit = units.First(u => u.Id == input.UnitId);
            unit.ProjectItemId = item.Id;
            unit.SerialNumber = normalizedInputs.First(i => i.UnitId == input.UnitId).Serial;
            unit.UpdatedAt = now;
        }

        item.Project.UpdatedAt = now;
        await _db.SaveChangesAsync(ct);
    }

    public async Task<IReadOnlyList<WarehouseUnitDto>> MapUnitsAsync(int warehouseItemId, CancellationToken ct)
    {
        var units = await _db.WarehouseUnits
            .AsNoTracking()
            .Where(u => u.WarehouseItemId == warehouseItemId)
            .Include(u => u.ProjectItem)
                .ThenInclude(pi => pi!.Project)
            .OrderBy(u => u.Id)
            .ToListAsync(ct);

        return units.Select(MapUnit).ToList();
    }

    public static WarehouseUnitDto MapUnit(WarehouseUnit unit) =>
        new(
            unit.Id,
            unit.SerialNumber,
            unit.WarehouseStockLotId,
            unit.ProjectItemId,
            unit.ProjectItem?.ProjectId,
            unit.ProjectItem?.Project?.Name,
            unit.ProjectItem?.Project?.Status);

    public static ProjectItemSerialDto MapProjectSerial(WarehouseUnit unit) =>
        new(unit.Id, unit.SerialNumber, unit.WarehouseStockLotId);

    private async Task EnsureUnitsForItemWithoutSaveAsync(WarehouseItem item, CancellationToken ct)
    {
        var lots = await _db.WarehouseStockLots
            .Where(l => l.WarehouseItemId == item.Id)
            .ToListAsync(ct);

        var now = DateTime.UtcNow;
        foreach (var lot in lots)
        {
            if (lot.QuantityReceived != decimal.Truncate(lot.QuantityReceived))
                continue;

            var target = (int)lot.QuantityReceived;
            var existing = await _db.WarehouseUnits.CountAsync(u => u.WarehouseStockLotId == lot.Id, ct);
            for (var i = existing; i < target; i++)
            {
                _db.WarehouseUnits.Add(new WarehouseUnit
                {
                    WarehouseItemId = item.Id,
                    WarehouseStockLotId = lot.Id,
                    CreatedAt = now,
                    UpdatedAt = now
                });
            }
        }

        await _db.SaveChangesAsync(ct);
    }

    private async Task AssignCompletedProjectUnitsAsync(int warehouseItemId, CancellationToken ct)
    {
        var completedLines = await _db.ProjectItems
            .Include(pi => pi.Project)
            .Include(pi => pi.ProjectItemLotAllocations)
            .Where(pi =>
                pi.WarehouseItemId == warehouseItemId &&
                pi.Project.Status == ProjectStatuses.Completed)
            .ToListAsync(ct);

        var now = DateTime.UtcNow;
        foreach (var line in completedLines)
        {
            foreach (var allocation in line.ProjectItemLotAllocations)
            {
                var needed = (int)decimal.Truncate(allocation.Quantity);
                var already = await _db.WarehouseUnits.CountAsync(
                    u => u.ProjectItemId == line.Id && u.WarehouseStockLotId == allocation.WarehouseStockLotId,
                    ct);
                var take = Math.Max(0, needed - already);
                if (take == 0)
                    continue;

                var free = await _db.WarehouseUnits
                    .Where(u =>
                        u.WarehouseItemId == warehouseItemId &&
                        u.WarehouseStockLotId == allocation.WarehouseStockLotId &&
                        u.ProjectItemId == null)
                    .OrderBy(u => u.Id)
                    .Take(take)
                    .ToListAsync(ct);

                foreach (var unit in free)
                {
                    unit.ProjectItemId = line.Id;
                    unit.UpdatedAt = now;
                }
            }
        }

        await _db.SaveChangesAsync(ct);
    }

    private async Task SyncOpenProjectUnitsForItemAsync(int warehouseItemId, CancellationToken ct)
    {
        var openLines = await _db.ProjectItems
            .Include(pi => pi.Project)
            .Include(pi => pi.WarehouseItem)
            .Include(pi => pi.ProjectItemLotAllocations)
            .Where(pi =>
                pi.WarehouseItemId == warehouseItemId &&
                (pi.Project.Status == ProjectStatuses.Awaiting ||
                 pi.Project.Status == ProjectStatuses.InProgress))
            .ToListAsync(ct);

        foreach (var line in openLines)
            await SyncProjectItemUnitsAsync(line, ct);

        await _db.SaveChangesAsync(ct);
    }

    private static List<string?> NormalizeSerialList(IReadOnlyList<string?>? serialNumbers, int count)
    {
        var result = Enumerable.Repeat<string?>(null, count).ToList();
        if (serialNumbers is null || serialNumbers.Count == 0)
            return result;

        if (serialNumbers.Count > count)
            throw new ValidationException(
                $"Кількість серійних номерів ({serialNumbers.Count}) перевищує кількість одиниць ({count}).");

        for (var i = 0; i < serialNumbers.Count; i++)
            result[i] = NormalizeSerial(serialNumbers[i]);

        return result;
    }
}

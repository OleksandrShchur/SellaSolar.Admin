using Microsoft.AspNetCore.Identity;
using Microsoft.EntityFrameworkCore;
using SellaSolar.Admin.Application.Common;
using SellaSolar.Admin.Application.DTOs;
using SellaSolar.Admin.Data.Context;
using SellaSolar.Admin.Data.Entities;
using SellaSolar.Admin.Domain.Authorization;
using SellaSolar.Admin.Domain.Constants;
using SellaSolar.Admin.Infrastructure.Identity;

namespace SellaSolar.Admin.Application.Services;

public class ProjectService
{
    private readonly SellaSolarAdminContext _db;
    private readonly ProjectMaterialsService _materials;
    private readonly ProjectCurrencyService _projectCurrency;
    private readonly UserManager<ApplicationUser> _userManager;

    public ProjectService(
        SellaSolarAdminContext db,
        ProjectMaterialsService materials,
        ProjectCurrencyService projectCurrency,
        UserManager<ApplicationUser> userManager)
    {
        _db = db;
        _materials = materials;
        _projectCurrency = projectCurrency;
        _userManager = userManager;
    }

    public async Task<IReadOnlyList<ProjectListItemDto>> GetAllAsync(
        string? status = null,
        string? search = null,
        CancellationToken ct = default)
    {
        var query = _db.Projects.AsNoTracking().AsQueryable();

        if (!string.IsNullOrWhiteSpace(status))
        {
            if (!ProjectStatuses.IsValid(status))
                throw new ValidationException("Status must be Awaiting, InProgress, or Completed.");
            query = query.Where(p => p.Status == status);
        }

        if (!string.IsNullOrWhiteSpace(search))
        {
            var term = search.Trim();
            query = query.Where(p =>
                p.Name.Contains(term) ||
                p.Address.Contains(term) ||
                p.CustomerName.Contains(term) ||
                p.CustomerPhone.Contains(term));
        }

        return await query
            .OrderByDescending(p => p.CreatedAt)
            .Select(p => new ProjectListItemDto(
                p.Id,
                p.Name,
                p.Address,
                p.Status,
                p.CustomerName,
                p.CustomerPhone,
                p.StartDate,
                p.EndDate,
                p.CreatedAt,
                p.ProjectWorkers.Count,
                (p.Status == ProjectStatuses.Awaiting || p.Status == ProjectStatuses.InProgress)
                    && p.ProjectItems.Any(i =>
                        i.WarehouseItemId == null
                            ? i.NeedsPurchase
                            : i.QuantityNeeded >
                              i.WarehouseItem!.QuantityInStock
                              - (i.WarehouseItem.ProjectItems
                                  .Where(o =>
                                      o.ProjectId != p.Id
                                      && (o.Project.Status == ProjectStatuses.Awaiting
                                          || o.Project.Status == ProjectStatuses.InProgress))
                                  .Sum(o => (decimal?)o.QuantityFromStock) ?? 0m))))
            .ToListAsync(ct);
    }

    public async Task<IReadOnlyList<ProjectListItemDto>> GetAssignedToUserAsync(
        string userId,
        CancellationToken ct = default)
    {
        return await _db.Projects
            .AsNoTracking()
            .Where(p =>
                p.ProjectWorkers.Any(pw => pw.UserId == userId)
                && (p.Status == ProjectStatuses.Awaiting || p.Status == ProjectStatuses.InProgress))
            .OrderByDescending(p => p.CreatedAt)
            .Select(p => new ProjectListItemDto(
                p.Id,
                p.Name,
                p.Address,
                p.Status,
                p.CustomerName,
                p.CustomerPhone,
                p.StartDate,
                p.EndDate,
                p.CreatedAt,
                p.ProjectWorkers.Count,
                p.ProjectItems.Any(i =>
                    i.WarehouseItemId == null
                        ? i.NeedsPurchase
                        : i.QuantityNeeded >
                          i.WarehouseItem!.QuantityInStock
                          - (i.WarehouseItem.ProjectItems
                              .Where(o =>
                                  o.ProjectId != p.Id
                                  && (o.Project.Status == ProjectStatuses.Awaiting
                                      || o.Project.Status == ProjectStatuses.InProgress))
                              .Sum(o => (decimal?)o.QuantityFromStock) ?? 0m))))
            .ToListAsync(ct);
    }

    /// <summary>
    /// Admin view: projects assigned to a user, filtered by scope.
    /// <paramref name="scope"/>: <c>active</c> (Awaiting / InProgress) or <c>finished</c> (Completed).
    /// </summary>
    public async Task<IReadOnlyList<AssignedProjectListItemDto>> GetAssignedProjectsForUserAsync(
        string userId,
        string scope,
        CancellationToken ct = default)
    {
        _ = await _userManager.FindByIdAsync(userId)
            ?? throw new NotFoundException("Користувача не знайдено.");

        var finished = string.Equals(scope, "finished", StringComparison.OrdinalIgnoreCase);
        if (!finished && !string.Equals(scope, "active", StringComparison.OrdinalIgnoreCase))
            throw new ValidationException("Scope must be active or finished.");

        var query = _db.Projects
            .AsNoTracking()
            .Where(p => p.ProjectWorkers.Any(pw => pw.UserId == userId));

        query = finished
            ? query.Where(p => p.Status == ProjectStatuses.Completed)
            : query.Where(p =>
                p.Status == ProjectStatuses.Awaiting || p.Status == ProjectStatuses.InProgress);

        return await query
            .OrderByDescending(p => p.CreatedAt)
            .Select(p => new AssignedProjectListItemDto(
                p.Id,
                p.Name,
                p.Address,
                p.Status,
                p.CustomerName,
                p.CustomerPhone,
                p.StartDate,
                p.EndDate,
                p.CreatedAt,
                p.ProjectWorkers
                    .Where(pw => pw.UserId == userId)
                    .Select(pw => pw.Id)
                    .FirstOrDefault(),
                p.ProjectWorkers
                    .Where(pw => pw.UserId == userId)
                    .Select(pw => pw.RoleOnProject)
                    .FirstOrDefault()))
            .ToListAsync(ct);
    }

    /// <summary>
    /// Read-only project detail for an assigned worker. Only open projects (Awaiting / InProgress).
    /// Strips costs, lot allocations, expenses, and co-workers.
    /// </summary>
    public async Task<ProjectDetailDto?> GetWorkerAssignedDetailAsync(
        int id,
        string userId,
        CancellationToken ct = default)
    {
        var project = await _db.Projects
            .AsNoTracking()
            .Include(p => p.ProjectCustomData)
            .Include(p => p.ProjectItems).ThenInclude(i => i.WarehouseItem)
            .Include(p => p.ProjectWorkers)
            .Include(p => p.ProjectPhotos)
            .FirstOrDefaultAsync(p => p.Id == id, ct);

        if (project is null)
            return null;

        if (!ProjectStatuses.IsOpen(project.Status))
            return null;

        if (!project.ProjectWorkers.Any(pw => pw.UserId == userId))
            return null;

        return MapWorkerDetail(project);
    }

    public async Task<ProjectDetailDto?> GetByIdAsync(int id, CancellationToken ct = default)
    {
        var project = await _db.Projects
            .AsNoTracking()
            .Include(p => p.ProjectCustomData)
            .Include(p => p.ProjectItems).ThenInclude(i => i.WarehouseItem)
                .ThenInclude(w => w!.WarehouseUnits)
            .Include(p => p.ProjectItems).ThenInclude(i => i.WarehouseUnits)
            .Include(p => p.ProjectItems).ThenInclude(i => i.ProjectItemLotAllocations)
                .ThenInclude(a => a.WarehouseStockLot)
            .Include(p => p.ProjectWorkers)
            .Include(p => p.ProjectPhotos)
            .Include(p => p.ProjectExpenses)
            .Include(p => p.ProjectPayments)
            .Include(p => p.ProjectExchangeRates)
            .FirstOrDefaultAsync(p => p.Id == id, ct);

        return project is null ? null : await MapDetailAsync(project, ct);
    }

    public async Task<ProjectDetailDto> CreateAsync(CreateProjectRequest request, CancellationToken ct = default)
    {
        ValidateProjectWrite(request.Name, request.Address, request.Status, request.CustomerName, request.CustomerPhone);
        if (!string.IsNullOrWhiteSpace(request.Currency) && !Currencies.IsSupported(request.Currency))
            throw new ValidationException("Валюта проєкту: UAH, USD або EUR.");

        var now = DateTime.UtcNow;
        var project = new Project
        {
            Name = request.Name.Trim(),
            Description = request.Description,
            Address = request.Address.Trim(),
            Status = request.Status,
            CustomerName = request.CustomerName.Trim(),
            CustomerPhone = request.CustomerPhone.Trim(),
            CustomerEmail = NormalizeEmail(request.CustomerEmail),
            StartDate = request.StartDate,
            EndDate = request.EndDate,
            CreatedAt = now,
            UpdatedAt = now
        };

        ApplyCustomData(project, request.CustomData);

        _db.Projects.Add(project);
        await _db.SaveChangesAsync(ct);

        if (!string.IsNullOrWhiteSpace(request.Currency))
            await _projectCurrency.SetCurrencyAsync(project.Id, request.Currency, ct);

        return (await GetByIdAsync(project.Id, ct))!;
    }

    public async Task<ProjectDetailDto> UpdateAsync(int id, UpdateProjectRequest request, CancellationToken ct = default)
    {
        ValidateProjectWrite(request.Name, request.Address, request.Status, request.CustomerName, request.CustomerPhone);

        var project = await _db.Projects
            .Include(p => p.ProjectCustomData)
            .Include(p => p.ProjectItems).ThenInclude(i => i.WarehouseItem)
            .Include(p => p.ProjectItems).ThenInclude(i => i.ProjectItemLotAllocations)
                .ThenInclude(a => a.WarehouseStockLot)
            .FirstOrDefaultAsync(p => p.Id == id, ct)
            ?? throw new NotFoundException($"Project {id} was not found.");

        var previousStatus = project.Status;
        if (previousStatus != ProjectStatuses.Completed && request.Status == ProjectStatuses.Completed)
        {
            throw new ConflictException(
                "Завершення проекту лише через кнопку «Завершити».");
        }

        project.Name = request.Name.Trim();
        project.Description = request.Description;
        project.Address = request.Address.Trim();
        project.Status = request.Status;
        project.CustomerName = request.CustomerName.Trim();
        project.CustomerPhone = request.CustomerPhone.Trim();
        project.CustomerEmail = NormalizeEmail(request.CustomerEmail);
        project.StartDate = request.StartDate;
        project.EndDate = request.EndDate;
        project.UpdatedAt = DateTime.UtcNow;

        _db.ProjectCustomData.RemoveRange(project.ProjectCustomData);
        project.ProjectCustomData.Clear();
        ApplyCustomData(project, request.CustomData);
        _materials.ApplyStatusStockTransition(project, previousStatus, request.Status);

        await _db.SaveChangesAsync(ct);
        return (await GetByIdAsync(project.Id, ct))!;
    }

    public async Task<ProjectDetailDto> UpdateStatusAsync(int id, string status, CancellationToken ct = default)
    {
        if (!ProjectStatuses.IsValid(status))
            throw new ValidationException("Status must be Awaiting, InProgress, or Completed.");

        var project = await _db.Projects
            .Include(p => p.ProjectItems).ThenInclude(i => i.WarehouseItem)
            .Include(p => p.ProjectItems).ThenInclude(i => i.ProjectItemLotAllocations)
                .ThenInclude(a => a.WarehouseStockLot)
            .FirstOrDefaultAsync(p => p.Id == id, ct)
            ?? throw new NotFoundException($"Project {id} was not found.");

        var previousStatus = project.Status;
        if (previousStatus != ProjectStatuses.Completed && status == ProjectStatuses.Completed)
            _materials.EnsureCanComplete(project);

        project.Status = status;
        if (status == ProjectStatuses.Completed && project.EndDate is null)
            project.EndDate = DateTime.UtcNow;
        if (status == ProjectStatuses.InProgress && project.StartDate is null)
            project.StartDate = DateTime.UtcNow;
        project.UpdatedAt = DateTime.UtcNow;

        _materials.ApplyStatusStockTransition(project, previousStatus, status);

        await _db.SaveChangesAsync(ct);
        return (await GetByIdAsync(id, ct))!;
    }

    public async Task DeleteAsync(int id, CancellationToken ct = default)
    {
        var project = await _db.Projects
            .Include(p => p.ProjectItems)
            .FirstOrDefaultAsync(p => p.Id == id, ct)
            ?? throw new NotFoundException($"Project {id} was not found.");

        if (project.Status != ProjectStatuses.Awaiting)
            throw new ConflictException("Проект можна видалити лише зі статусу «Очікує».");

        if (project.ProjectItems.Count > 0)
            throw new ConflictException(
                "Неможливо видалити проект, до якого призначені матеріали. Спочатку приберіть усі матеріали.");

        // Cascade removes photos, workers, expenses, custom data. Photo files are cleaned in the controller.
        _db.Projects.Remove(project);
        await _db.SaveChangesAsync(ct);
    }

    public Task<ProjectItemDto> AddItemAsync(int projectId, AssignProjectItemRequest request, CancellationToken ct = default) =>
        _materials.AddItemAsync(projectId, request, ct);

    public Task<ProjectItemDto> UpdateItemAsync(
        int projectId,
        int projectItemId,
        UpdateProjectItemRequest request,
        CancellationToken ct = default) =>
        _materials.UpdateItemAsync(projectId, projectItemId, request, ct);

    public Task<ProjectItemDto> SetItemAllocationsAsync(
        int projectId,
        int projectItemId,
        SetProjectItemAllocationsRequest request,
        CancellationToken ct = default) =>
        _materials.SetAllocationsAsync(projectId, projectItemId, request, ct);

    public Task<ProjectItemDto> SetItemSerialsAsync(
        int projectId,
        int projectItemId,
        SetProjectItemSerialsRequest request,
        CancellationToken ct = default) =>
        _materials.SetItemSerialsAsync(projectId, projectItemId, request, ct);

    public Task RemoveItemAsync(int projectId, int projectItemId, CancellationToken ct = default) =>
        _materials.RemoveItemAsync(projectId, projectItemId, ct);

    public async Task<ProjectWorkerDto> AssignWorkerAsync(int projectId, AssignProjectWorkerRequest request, CancellationToken ct = default)
    {
        var project = await _db.Projects.FirstOrDefaultAsync(p => p.Id == projectId, ct)
            ?? throw new NotFoundException($"Project {projectId} was not found.");

        if (!ProjectStatuses.IsOpen(project.Status))
            throw new ValidationException(
                "Неможливо призначити працівника на завершений проект. Спочатку поверніть проект у роботу.");

        if (string.IsNullOrWhiteSpace(request.UserId))
            throw new ValidationException("Працівника не вибрано.");

        var user = await _userManager.FindByIdAsync(request.UserId)
            ?? throw new NotFoundException("Працівника не знайдено.");

        if (!await _userManager.IsInRoleAsync(user, AppRoles.Worker))
            throw new ValidationException("Призначати на проект можна лише користувачів з роллю «Виконавець».");

        if (!user.IsActive || user.IsBlocked)
            throw new ValidationException("Не можна призначити неактивного або заблокованого працівника.");

        var exists = await _db.ProjectWorkers
            .AnyAsync(pw => pw.ProjectId == projectId && pw.UserId == request.UserId, ct);
        if (exists)
            throw new ConflictException("Працівника вже призначено на цей проект.");

        var entity = new ProjectWorker
        {
            ProjectId = project.Id,
            UserId = user.Id,
            RoleOnProject = string.IsNullOrWhiteSpace(request.RoleOnProject) ? null : request.RoleOnProject.Trim(),
            AssignedAt = DateTime.UtcNow
        };

        _db.ProjectWorkers.Add(entity);
        project.UpdatedAt = DateTime.UtcNow;
        await _db.SaveChangesAsync(ct);

        return new ProjectWorkerDto(
            entity.Id,
            user.Id,
            user.FullName,
            user.WorkerType,
            user.PhoneNumber,
            entity.RoleOnProject,
            entity.AssignedAt);
    }

    public async Task RemoveWorkerAsync(int projectId, int projectWorkerId, CancellationToken ct = default)
    {
        var entity = await _db.ProjectWorkers
            .FirstOrDefaultAsync(pw => pw.Id == projectWorkerId && pw.ProjectId == projectId, ct)
            ?? throw new NotFoundException($"Project worker assignment {projectWorkerId} was not found.");

        var project = await _db.Projects.FirstAsync(p => p.Id == projectId, ct);
        if (!ProjectStatuses.IsOpen(project.Status))
            throw new ValidationException(
                "Неможливо прибрати працівника з завершеного проекту. Спочатку поверніть проект у роботу.");

        project.UpdatedAt = DateTime.UtcNow;

        _db.ProjectWorkers.Remove(entity);
        await _db.SaveChangesAsync(ct);
    }

    public async Task<ProjectPhotoDto> AddPhotoAsync(
        int projectId,
        string relativeUrl,
        string? caption,
        CancellationToken ct = default)
    {
        var project = await _db.Projects.FirstOrDefaultAsync(p => p.Id == projectId, ct)
            ?? throw new NotFoundException($"Project {projectId} was not found.");

        var photo = new ProjectPhoto
        {
            ProjectId = project.Id,
            FilePathOrUrl = relativeUrl,
            Caption = string.IsNullOrWhiteSpace(caption) ? null : caption.Trim(),
            UploadedAt = DateTime.UtcNow
        };

        _db.ProjectPhotos.Add(photo);
        project.UpdatedAt = DateTime.UtcNow;
        await _db.SaveChangesAsync(ct);

        return new ProjectPhotoDto(photo.Id, photo.FilePathOrUrl, photo.Caption, photo.UploadedAt);
    }

    public async Task<string> RemovePhotoAsync(int projectId, int photoId, CancellationToken ct = default)
    {
        var photo = await _db.ProjectPhotos
            .FirstOrDefaultAsync(p => p.Id == photoId && p.ProjectId == projectId, ct)
            ?? throw new NotFoundException($"Photo {photoId} was not found.");

        var path = photo.FilePathOrUrl;
        var project = await _db.Projects.FirstAsync(p => p.Id == projectId, ct);
        project.UpdatedAt = DateTime.UtcNow;
        _db.ProjectPhotos.Remove(photo);
        await _db.SaveChangesAsync(ct);
        return path;
    }

    public async Task<ProjectExpenseDto> AddExpenseAsync(
        int projectId,
        CreateProjectExpenseRequest request,
        CancellationToken ct = default)
    {
        var project = await _db.Projects.FirstOrDefaultAsync(p => p.Id == projectId, ct)
            ?? throw new NotFoundException($"Project {projectId} was not found.");

        EnsureProjectOpenForExpenseEdits(project.Status);
        ValidateExpenseWrite(request.Category, request.Amount, request.Currency);

        var now = DateTime.UtcNow;
        var entity = new ProjectExpense
        {
            ProjectId = project.Id,
            Category = request.Category.Trim(),
            Amount = request.Amount,
            ExpenseDate = request.ExpenseDate,
            Notes = string.IsNullOrWhiteSpace(request.Notes) ? null : request.Notes.Trim(),
            Currency = Currencies.Normalize(request.Currency),
            CreatedAt = now,
            UpdatedAt = now
        };

        _db.ProjectExpenses.Add(entity);
        project.UpdatedAt = now;
        await _db.SaveChangesAsync(ct);
        await TryEnsureExchangeRatesAsync(project, ct);

        return MapExpense(entity);
    }

    public async Task<ProjectExpenseDto> UpdateExpenseAsync(
        int projectId,
        int expenseId,
        UpdateProjectExpenseRequest request,
        CancellationToken ct = default)
    {
        var entity = await _db.ProjectExpenses
            .Include(e => e.Project)
            .FirstOrDefaultAsync(e => e.Id == expenseId && e.ProjectId == projectId, ct)
            ?? throw new NotFoundException($"Expense {expenseId} was not found.");

        EnsureProjectOpenForExpenseEdits(entity.Project.Status);
        ValidateExpenseWrite(request.Category, request.Amount, request.Currency);

        var now = DateTime.UtcNow;
        entity.Category = request.Category.Trim();
        entity.Amount = request.Amount;
        entity.ExpenseDate = request.ExpenseDate;
        entity.Notes = string.IsNullOrWhiteSpace(request.Notes) ? null : request.Notes.Trim();
        entity.Currency = Currencies.Normalize(request.Currency);
        entity.UpdatedAt = now;
        entity.Project.UpdatedAt = now;

        await _db.SaveChangesAsync(ct);
        await TryEnsureExchangeRatesAsync(entity.Project, ct);
        return MapExpense(entity);
    }

    public async Task RemoveExpenseAsync(int projectId, int expenseId, CancellationToken ct = default)
    {
        var entity = await _db.ProjectExpenses
            .Include(e => e.Project)
            .FirstOrDefaultAsync(e => e.Id == expenseId && e.ProjectId == projectId, ct)
            ?? throw new NotFoundException($"Expense {expenseId} was not found.");

        EnsureProjectOpenForExpenseEdits(entity.Project.Status);

        entity.Project.UpdatedAt = DateTime.UtcNow;
        _db.ProjectExpenses.Remove(entity);
        await _db.SaveChangesAsync(ct);
    }

    private static void EnsureProjectOpenForExpenseEdits(string status)
    {
        if (!ProjectStatuses.IsOpen(status))
            throw new ValidationException("Витрати можна змінювати лише для активних проектів.");
    }

    private static void ValidateExpenseWrite(string category, decimal amount, string? currency)
    {
        if (string.IsNullOrWhiteSpace(category))
            throw new ValidationException("Назва обов'язкова.");
        if (category.Trim().Length > 200)
            throw new ValidationException("Назва не може перевищувати 200 символів.");
        if (amount <= 0)
            throw new ValidationException("Сума повинна бути більшою за нуль.");
        if (!Currencies.IsSupported(currency))
            throw new ValidationException("Валюта витрати: UAH, USD або EUR.");
    }

    private async Task TryEnsureExchangeRatesAsync(Project project, CancellationToken ct)
    {
        if (string.IsNullOrWhiteSpace(project.Currency) || project.UseManualExchangeRates)
            return;

        try
        {
            await _projectCurrency.EnsureExchangeRatesAsync(project.Id, forceRefresh: false, ct);
        }
        catch (Exception ex) when (ex is not OperationCanceledException)
        {
            // Rates stay as-is; the expenses tab converts only when a saved rate exists.
        }
    }

    private static ProjectExpenseDto MapExpense(ProjectExpense entity) =>
        new(
            entity.Id,
            entity.Category,
            entity.Amount,
            entity.ExpenseDate,
            entity.Notes,
            entity.CreatedAt,
            entity.UpdatedAt,
            entity.Currency);

    public async Task<ProjectPaymentDto> AddPaymentAsync(
        int projectId,
        CreateProjectPaymentRequest request,
        CancellationToken ct = default)
    {
        var project = await _db.Projects.FirstOrDefaultAsync(p => p.Id == projectId, ct)
            ?? throw new NotFoundException($"Project {projectId} was not found.");

        EnsureProjectOpenForPaymentEdits(project.Status);
        ValidatePaymentWrite(request.Amount, request.Currency, request.Notes);

        var now = DateTime.UtcNow;
        var entity = new ProjectPayment
        {
            ProjectId = project.Id,
            Amount = request.Amount,
            PaymentDate = request.PaymentDate,
            Notes = string.IsNullOrWhiteSpace(request.Notes) ? null : request.Notes.Trim(),
            Currency = Currencies.Normalize(request.Currency),
            CreatedAt = now,
            UpdatedAt = now
        };

        _db.ProjectPayments.Add(entity);
        project.UpdatedAt = now;
        await _db.SaveChangesAsync(ct);
        await TryEnsureExchangeRatesAsync(project, ct);

        return MapPayment(entity);
    }

    public async Task<ProjectPaymentDto> UpdatePaymentAsync(
        int projectId,
        int paymentId,
        UpdateProjectPaymentRequest request,
        CancellationToken ct = default)
    {
        var entity = await _db.ProjectPayments
            .Include(p => p.Project)
            .FirstOrDefaultAsync(p => p.Id == paymentId && p.ProjectId == projectId, ct)
            ?? throw new NotFoundException($"Payment {paymentId} was not found.");

        EnsureProjectOpenForPaymentEdits(entity.Project.Status);
        ValidatePaymentWrite(request.Amount, request.Currency, request.Notes);

        var now = DateTime.UtcNow;
        entity.Amount = request.Amount;
        entity.PaymentDate = request.PaymentDate;
        entity.Notes = string.IsNullOrWhiteSpace(request.Notes) ? null : request.Notes.Trim();
        entity.Currency = Currencies.Normalize(request.Currency);
        entity.UpdatedAt = now;
        entity.Project.UpdatedAt = now;

        await _db.SaveChangesAsync(ct);
        await TryEnsureExchangeRatesAsync(entity.Project, ct);
        return MapPayment(entity);
    }

    public async Task RemovePaymentAsync(int projectId, int paymentId, CancellationToken ct = default)
    {
        var entity = await _db.ProjectPayments
            .Include(p => p.Project)
            .FirstOrDefaultAsync(p => p.Id == paymentId && p.ProjectId == projectId, ct)
            ?? throw new NotFoundException($"Payment {paymentId} was not found.");

        EnsureProjectOpenForPaymentEdits(entity.Project.Status);

        entity.Project.UpdatedAt = DateTime.UtcNow;
        _db.ProjectPayments.Remove(entity);
        await _db.SaveChangesAsync(ct);
    }

    private static void EnsureProjectOpenForPaymentEdits(string status)
    {
        if (!ProjectStatuses.IsOpen(status))
            throw new ValidationException("Оплати та аванси можна змінювати лише для активних проектів.");
    }

    private static void ValidatePaymentWrite(decimal amount, string? currency, string? notes)
    {
        if (amount <= 0)
            throw new ValidationException("Сума оплати повинна бути більшою за нуль.");
        if (!Currencies.IsSupported(currency))
            throw new ValidationException("Валюта оплати: UAH, USD або EUR.");
        if (notes is not null && notes.Trim().Length > 500)
            throw new ValidationException("Нотатка не може перевищувати 500 символів.");
    }

    private static ProjectPaymentDto MapPayment(ProjectPayment entity) =>
        new(
            entity.Id,
            entity.Amount,
            entity.PaymentDate,
            entity.Notes,
            entity.CreatedAt,
            entity.UpdatedAt,
            entity.Currency);

    private static void ValidateProjectWrite(
        string name,
        string address,
        string status,
        string customerName,
        string customerPhone)
    {
        if (string.IsNullOrWhiteSpace(name))
            throw new ValidationException("Name is required.");
        if (string.IsNullOrWhiteSpace(address))
            throw new ValidationException("Address is required.");
        if (string.IsNullOrWhiteSpace(customerName))
            throw new ValidationException("CustomerName is required.");
        if (string.IsNullOrWhiteSpace(customerPhone))
            throw new ValidationException("CustomerPhone is required.");
        if (!ProjectStatuses.IsValid(status))
            throw new ValidationException("Status must be Awaiting, InProgress, or Completed.");
    }

    private static string? NormalizeEmail(string? email) =>
        string.IsNullOrWhiteSpace(email) ? null : email.Trim();

    private static void ApplyCustomData(Project project, IReadOnlyList<CustomDataDto>? customData)
    {
        if (customData is null) return;

        foreach (var item in customData.Where(c => !string.IsNullOrWhiteSpace(c.Key)))
        {
            project.ProjectCustomData.Add(new ProjectCustomDatum
            {
                Key = item.Key.Trim(),
                Value = item.Value ?? string.Empty
            });
        }
    }

    private static ProjectDetailDto MapWorkerDetail(Project project)
    {
        return new ProjectDetailDto(
            project.Id,
            project.Name,
            project.Description,
            project.Address,
            project.Status,
            project.CustomerName,
            project.CustomerPhone,
            project.CustomerEmail,
            project.StartDate,
            project.EndDate,
            project.CreatedAt,
            project.UpdatedAt,
            project.Currency,
            project.UseManualExchangeRates,
            Array.Empty<ProjectExchangeRateDto>(),
            project.ProjectCustomData
                .OrderBy(c => c.Key)
                .Select(c => new CustomDataDto(c.Key, c.Value))
                .ToList(),
            project.ProjectItems
                .OrderBy(i => i.WarehouseItemId == null
                    ? i.RequestedName
                    : i.WarehouseItem!.Name)
                .Select(MapWorkerItem)
                .ToList(),
            Array.Empty<ProjectWorkerDto>(),
            project.ProjectPhotos
                .OrderByDescending(p => p.UploadedAt)
                .Select(p => new ProjectPhotoDto(p.Id, p.FilePathOrUrl, p.Caption, p.UploadedAt))
                .ToList(),
            Array.Empty<ProjectExpenseDto>(),
            Array.Empty<ProjectPaymentDto>());
    }

    private static ProjectItemDto MapWorkerItem(ProjectItem i)
    {
        var isNonCatalog = i.WarehouseItemId is null || i.WarehouseItem is null;
        var name = isNonCatalog ? (i.RequestedName ?? string.Empty) : i.WarehouseItem!.Name;
        var category = isNonCatalog ? (i.RequestedCategory ?? string.Empty) : i.WarehouseItem!.Category;
        var unit = isNonCatalog ? (i.RequestedUnit ?? string.Empty) : i.WarehouseItem!.Unit;

        return new ProjectItemDto(
            i.Id,
            WarehouseItemId: null,
            name,
            category,
            unit,
            i.QuantityNeeded,
            QuantityFromStock: 0,
            QuantityToPurchase: 0,
            NeedsPurchase: false,
            QuantityInStock: 0,
            QuantityAvailable: 0,
            isNonCatalog,
            Allocations: Array.Empty<ProjectItemLotAllocationDto>(),
            CostFromStock: null,
            SellFromStock: null,
            Currency: isNonCatalog ? null : i.WarehouseItem!.Currency);
    }

    private async Task<ProjectDetailDto> MapDetailAsync(Project project, CancellationToken ct)
    {
        var userIds = project.ProjectWorkers.Select(w => w.UserId).Distinct().ToList();
        var users = await _userManager.Users
            .AsNoTracking()
            .Where(u => userIds.Contains(u.Id))
            .ToDictionaryAsync(u => u.Id, ct);

        var warehouseItemIds = project.ProjectItems
            .Where(i => i.WarehouseItemId is not null)
            .Select(i => i.WarehouseItemId!.Value)
            .Distinct()
            .ToList();

        var reservedByOthers = await _materials.GetReservedByOthersAsync(
            warehouseItemIds,
            excludeProjectId: project.Id,
            ct);

        var lotIds = project.ProjectItems
            .SelectMany(i => i.ProjectItemLotAllocations)
            .Select(a => a.WarehouseStockLotId)
            .Distinct()
            .ToList();

        var allOpenLotReserved = await _db.ProjectItemLotAllocations
            .AsNoTracking()
            .Where(a =>
                lotIds.Contains(a.WarehouseStockLotId) &&
                (a.ProjectItem.Project.Status == ProjectStatuses.Awaiting ||
                 a.ProjectItem.Project.Status == ProjectStatuses.InProgress) &&
                a.ProjectItem.ProjectId != project.Id)
            .GroupBy(a => a.WarehouseStockLotId)
            .Select(g => new { LotId = g.Key, Reserved = g.Sum(x => x.Quantity) })
            .ToDictionaryAsync(x => x.LotId, x => x.Reserved, ct);

        return new ProjectDetailDto(
            project.Id,
            project.Name,
            project.Description,
            project.Address,
            project.Status,
            project.CustomerName,
            project.CustomerPhone,
            project.CustomerEmail,
            project.StartDate,
            project.EndDate,
            project.CreatedAt,
            project.UpdatedAt,
            project.Currency,
            project.UseManualExchangeRates,
            project.ProjectExchangeRates
                .OrderBy(r => r.FromCurrency)
                .Select(r => new ProjectExchangeRateDto(
                    r.FromCurrency,
                    r.Rate,
                    r.RateDate,
                    r.FetchedAt,
                    r.Source))
                .ToList(),
            project.ProjectCustomData
                .OrderBy(c => c.Key)
                .Select(c => new CustomDataDto(c.Key, c.Value))
                .ToList(),
            project.ProjectItems
                .OrderBy(i => i.WarehouseItemId == null
                    ? i.RequestedName
                    : i.WarehouseItem!.Name)
                .Select(i =>
                {
                    if (i.WarehouseItemId is null || i.WarehouseItem is null)
                        return ProjectMaterialsService.MapNonCatalog(i);

                    var available = Math.Max(
                        0,
                        i.WarehouseItem.QuantityInStock - reservedByOthers.GetValueOrDefault(i.WarehouseItemId.Value));
                    return ProjectMaterialsService.MapCatalog(
                        i,
                        i.WarehouseItem,
                        available,
                        allOpenLotReserved);
                })
                .ToList(),
            project.ProjectWorkers
                .OrderBy(w => users.TryGetValue(w.UserId, out var u) ? u.FullName : w.UserId)
                .Select(w =>
                {
                    users.TryGetValue(w.UserId, out var user);
                    return new ProjectWorkerDto(
                        w.Id,
                        w.UserId,
                        user?.FullName ?? w.UserId,
                        user?.WorkerType,
                        user?.PhoneNumber,
                        w.RoleOnProject,
                        w.AssignedAt);
                })
                .ToList(),
            project.ProjectPhotos
                .OrderByDescending(p => p.UploadedAt)
                .Select(p => new ProjectPhotoDto(p.Id, p.FilePathOrUrl, p.Caption, p.UploadedAt))
                .ToList(),
            project.ProjectExpenses
                .OrderByDescending(e => e.ExpenseDate ?? e.CreatedAt)
                .ThenByDescending(e => e.Id)
                .Select(MapExpense)
                .ToList(),
            project.ProjectPayments
                .OrderByDescending(p => p.PaymentDate ?? p.CreatedAt)
                .ThenByDescending(p => p.Id)
                .Select(MapPayment)
                .ToList());
    }
}

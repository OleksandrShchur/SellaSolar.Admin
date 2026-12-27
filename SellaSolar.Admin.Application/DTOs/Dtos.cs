namespace SellaSolar.Admin.Application.DTOs;

public record CustomDataDto(string Key, string Value);

public record ProjectListItemDto(
    int Id,
    string Name,
    string Address,
    string Status,
    string CustomerName,
    string CustomerPhone,
    DateTime? StartDate,
    DateTime? EndDate,
    DateTime CreatedAt,
    int AssignedWorkerCount,
    bool HasPurchaseNeeds);

/// <summary>Project assigned to a specific user (admin user-detail view).</summary>
public record AssignedProjectListItemDto(
    int Id,
    string Name,
    string Address,
    string Status,
    string CustomerName,
    string CustomerPhone,
    DateTime? StartDate,
    DateTime? EndDate,
    DateTime CreatedAt,
    int AssignmentId,
    string? RoleOnProject);

public record ProjectItemLotAllocationDto(
    int LotId,
    decimal UnitCost,
    decimal? UnitSellPrice,
    decimal Quantity,
    DateTime ReceivedAt,
    /// <summary>Free qty on lot for new/changed allocations (includes this item's current allocation on the lot).</summary>
    decimal? QuantityFreeOnLot);

public record ProjectItemDto(
    int Id,
    int? WarehouseItemId,
    string Name,
    string Category,
    string Unit,
    decimal QuantityNeeded,
    decimal QuantityFromStock,
    decimal QuantityToPurchase,
    bool NeedsPurchase,
    decimal QuantityInStock,
    /// <summary>On-hand stock minus amounts reserved by other open projects.</summary>
    decimal QuantityAvailable,
    bool IsNonCatalog,
    IReadOnlyList<ProjectItemLotAllocationDto> Allocations,
    /// <summary>Sum of quantity × unitCost over allocations. Null when no allocations.</summary>
    decimal? CostFromStock,
    /// <summary>Sum of quantity × unitSellPrice when all allocated lots have sell price. Null otherwise.</summary>
    decimal? SellFromStock,
    /// <summary>Warehouse item currency (USD/UAH/EUR). Null for legacy / non-catalog.</summary>
    string? Currency,
    bool TrackSerialNumber = false,
    bool HasManufacturerWarranty = false,
    int? WarrantyYears = null,
    IReadOnlyList<ProjectItemSerialDto>? AssignedSerials = null,
    IReadOnlyList<ProjectItemSerialDto>? AvailableSerials = null);

public record ProjectItemSerialDto(
    int UnitId,
    string? SerialNumber,
    int? LotId);

public record ProjectWorkerDto(
    int Id,
    string UserId,
    string FullName,
    string? WorkerType,
    string? Phone,
    string? RoleOnProject,
    DateTime AssignedAt);

public record ProjectPhotoDto(
    int Id,
    string Url,
    string? Caption,
    DateTime UploadedAt);

public record ProjectExpenseDto(
    int Id,
    string Category,
    decimal Amount,
    DateTime? ExpenseDate,
    string? Notes,
    DateTime CreatedAt,
    DateTime UpdatedAt,
    /// <summary>USD / UAH / EUR.</summary>
    string Currency);

public record ProjectExchangeRateDto(
    string FromCurrency,
    decimal Rate,
    DateTime RateDate,
    DateTime FetchedAt,
    string Source);

public record ProjectDetailDto(
    int Id,
    string Name,
    string? Description,
    string Address,
    string Status,
    string CustomerName,
    string CustomerPhone,
    string? CustomerEmail,
    DateTime? StartDate,
    DateTime? EndDate,
    DateTime CreatedAt,
    DateTime UpdatedAt,
    /// <summary>Report equivalent currency. Null until set (required to generate akt).</summary>
    string? Currency,
    bool UseManualExchangeRates,
    IReadOnlyList<ProjectExchangeRateDto> ExchangeRates,
    IReadOnlyList<CustomDataDto> CustomData,
    IReadOnlyList<ProjectItemDto> Items,
    IReadOnlyList<ProjectWorkerDto> Workers,
    IReadOnlyList<ProjectPhotoDto> Photos,
    IReadOnlyList<ProjectExpenseDto> Expenses,
    IReadOnlyList<ProjectPaymentDto> Payments);

public record CreateProjectRequest(
    string Name,
    string? Description,
    string Address,
    string Status,
    string CustomerName,
    string CustomerPhone,
    string? CustomerEmail,
    DateTime? StartDate,
    DateTime? EndDate,
    IReadOnlyList<CustomDataDto>? CustomData,
    string? Currency = null);

public record UpdateProjectRequest(
    string Name,
    string? Description,
    string Address,
    string Status,
    string CustomerName,
    string CustomerPhone,
    string? CustomerEmail,
    DateTime? StartDate,
    DateTime? EndDate,
    IReadOnlyList<CustomDataDto>? CustomData);

public record UpdateProjectCurrencyRequest(string? Currency);

public record RefreshProjectExchangeRatesRequest(bool ForceRefresh = false);

public record ManualExchangeRateInput(string FromCurrency, decimal Rate);

public record SetManualExchangeRatesRequest(
    bool UseManualExchangeRates,
    IReadOnlyList<ManualExchangeRateInput>? Rates = null);

public record UpdateProjectStatusRequest(string Status);

public record AssignProjectItemRequest(
    int? WarehouseItemId,
    decimal QuantityNeeded,
    string? RequestedName,
    string? RequestedCategory,
    string? RequestedUnit,
    /// <summary>Required when creating a new catalog item via «Новий матеріал».</summary>
    string? Currency);

public record UpdateProjectItemRequest(decimal QuantityNeeded);

public record ProjectItemLotAllocationInput(int WarehouseStockLotId, decimal Quantity);

public record SetProjectItemAllocationsRequest(IReadOnlyList<ProjectItemLotAllocationInput> Allocations);

public record AssignProjectWorkerRequest(string UserId, string? RoleOnProject);

public record CreateProjectExpenseRequest(
    string Category,
    decimal Amount,
    DateTime? ExpenseDate,
    string? Notes,
    string Currency);

public record UpdateProjectExpenseRequest(
    string Category,
    decimal Amount,
    DateTime? ExpenseDate,
    string? Notes,
    string Currency);

public record ProjectPaymentDto(
    int Id,
    decimal Amount,
    DateTime? PaymentDate,
    string? Notes,
    DateTime CreatedAt,
    DateTime UpdatedAt,
    string Currency);

public record CreateProjectPaymentRequest(
    decimal Amount,
    DateTime? PaymentDate,
    string? Notes,
    string Currency);

public record UpdateProjectPaymentRequest(
    decimal Amount,
    DateTime? PaymentDate,
    string? Notes,
    string Currency);

public record WarehouseItemListDto(
    int Id,
    string Name,
    string Category,
    string Unit,
    decimal QuantityInStock,
    /// <summary>On-hand minus amounts reserved by open projects.</summary>
    decimal QuantityAvailable,
    string? Supplier,
    string? Notes,
    decimal? LowStockThreshold,
    /// <summary>USD, UAH, or EUR. Null for legacy items until set.</summary>
    string? Currency,
    bool IsLowStock,
    int UsedInProjectsCount,
    decimal QuantityToOrder,
    bool TrackSerialNumber = false,
    bool HasManufacturerWarranty = false,
    int? WarrantyYears = null);

public record WarehouseLotProjectUsageDto(
    int ProjectId,
    string ProjectName,
    string ProjectStatus,
    decimal QuantityAllocated);

public record WarehouseStockLotDto(
    int LotId,
    decimal UnitCost,
    decimal? UnitSellPrice,
    decimal QuantityOnHand,
    decimal QuantityReserved,
    decimal QuantityFree,
    DateTime ReceivedAt,
    string? Supplier,
    string? Notes,
    /// <summary>Open projects (Awaiting / InProgress) that allocate from this lot.</summary>
    IReadOnlyList<WarehouseLotProjectUsageDto> UsedInProjects);

public record WarehouseItemDetailDto(
    int Id,
    string Name,
    string Category,
    string Unit,
    decimal QuantityInStock,
    /// <summary>On-hand minus amounts reserved by open projects.</summary>
    decimal QuantityAvailable,
    string? Supplier,
    string? Notes,
    decimal? LowStockThreshold,
    /// <summary>USD, UAH, or EUR. Null for legacy items until set.</summary>
    string? Currency,
    bool IsLowStock,
    IReadOnlyList<WarehouseStockLotDto> Lots,
    IReadOnlyList<WarehouseItemProjectUsageDto> Projects,
    bool TrackSerialNumber = false,
    bool HasManufacturerWarranty = false,
    int? WarrantyYears = null,
    IReadOnlyList<WarehouseUnitDto>? Units = null);

public record WarehouseUnitDto(
    int Id,
    string? SerialNumber,
    int? LotId,
    int? ProjectItemId,
    int? ProjectId,
    string? ProjectName,
    string? ProjectStatus);

public record WarehouseItemProjectUsageDto(
    int ProjectId,
    string ProjectName,
    string ProjectStatus,
    decimal QuantityNeeded,
    decimal QuantityFromStock,
    bool NeedsPurchase);

public record CreateWarehouseItemRequest(
    string Name,
    string Category,
    string Unit,
    decimal QuantityInStock,
    /// <summary>Required. Inventory price currency: USD, UAH, or EUR.</summary>
    string Currency,
    /// <summary>Optional initial lot unit cost when QuantityInStock &gt; 0. Also stored as last purchase price.</summary>
    decimal? Price,
    /// <summary>Required when QuantityInStock &gt; 0. Initial lot customer sell price.</summary>
    decimal? UnitSellPrice,
    string? Supplier,
    string? Notes,
    decimal? LowStockThreshold,
    bool TrackSerialNumber = false,
    bool HasManufacturerWarranty = false,
    int? WarrantyYears = null,
    IReadOnlyList<string?>? SerialNumbers = null);

public record UpdateWarehouseItemRequest(
    string Name,
    string Category,
    string Unit,
    /// <summary>Required. Inventory price currency: USD, UAH, or EUR. Changing does not convert prices.</summary>
    string Currency,
    string? Supplier,
    string? Notes,
    decimal? LowStockThreshold,
    bool TrackSerialNumber = false,
    bool HasManufacturerWarranty = false,
    int? WarrantyYears = null);

public record PromotePurchaseRequestToCatalogRequest(string Currency);

public record ReceiveWarehouseStockRequest(
    decimal Quantity,
    decimal UnitCost,
    decimal UnitSellPrice,
    string? Supplier,
    string? Notes,
    DateTime? ReceivedAt,
    int? AllocateToProjectItemId,
    decimal? AllocateQuantity,
    IReadOnlyList<string?>? SerialNumbers = null);

public record UpdateWarehouseUnitSerialRequest(string? SerialNumber);

public record SetProjectItemSerialsRequest(
    IReadOnlyList<ProjectItemSerialInput> Units);

public record ProjectItemSerialInput(int UnitId, string? SerialNumber);

public record UpdateWarehouseStockLotRequest(decimal UnitSellPrice);

public record NonCatalogPurchaseRequestDto(
    int ProjectItemId,
    int ProjectId,
    string ProjectName,
    string ProjectStatus,
    string Name,
    string Category,
    string Unit,
    decimal QuantityToPurchase,
    /// <summary>Set when the line is already linked to a catalog item (qty may still be 0).</summary>
    int? WarehouseItemId);

/// <summary>
/// Reason a project material blocks akt generation.
/// Values: allocation (purchase/lot split), sellPrice, currency, serialNumber.
/// </summary>
public record ProjectReportBlockingItemDto(
    string Name,
    int ProjectItemId,
    int? WarehouseItemId,
    string Reason);

public record ProjectReportReadinessDto(
    bool CanGenerate,
    string? Message,
    IReadOnlyList<ProjectReportBlockingItemDto> BlockingItems);

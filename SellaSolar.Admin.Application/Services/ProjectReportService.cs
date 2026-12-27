using System.Globalization;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Hosting;
using QuestPDF.Fluent;
using QuestPDF.Helpers;
using QuestPDF.Infrastructure;
using SellaSolar.Admin.Application.Common;
using SellaSolar.Admin.Application.DTOs;
using SellaSolar.Admin.Data.Context;
using SellaSolar.Admin.Data.Entities;
using SellaSolar.Admin.Domain.Constants;

namespace SellaSolar.Admin.Application.Services;

public class ProjectReportService
{
    public static readonly string BrandOrange = "#E6670C";

    private static readonly CultureInfo Uk = CultureInfo.GetCultureInfo("uk-UA");
    private static readonly string[] UkMonthsTitle =
    [
        "Січня", "Лютого", "Березня", "Квітня", "Травня", "Червня",
        "Липня", "Серпня", "Вересня", "Жовтня", "Листопада", "Грудня"
    ];

    private static readonly string[] DefaultSellerLines =
    [
        "ФОП Карлічук Я.В.",
        "АТ «УНІВЕРСАЛ БАНК»",
        "IBAN: UA233220010000026000350064724",
        "ЄДРПОУ: 3695303673",
        "МФО: 322001",
        "тел. 068 66 96 774",
        "селище Товсте, вул.С.Наливайка 67",
        "e.mail: sella.solarix@gmail.com",
    ];

    private const string GoverlaUrl = "https://goverla.ua/";

    private const string AcceptanceText =
        "Замовник підтверджує, що роботи виконані в повному обсязі, а обладнання передане відповідно до погодженої специфікації. " +
        "Зауважень щодо якості виконаних робіт, комплектності та стану переданого обладнання не має. " +
        "Претензій до Виконавця не висуває.";

    private readonly SellaSolarAdminContext _db;
    private readonly IHostEnvironment _env;
    private readonly ProjectCurrencyService _projectCurrency;

    public ProjectReportService(
        SellaSolarAdminContext db,
        IHostEnvironment env,
        ProjectCurrencyService projectCurrency)
    {
        _db = db;
        _env = env;
        _projectCurrency = projectCurrency;
    }

    public async Task<ProjectReportReadinessDto> GetReadinessAsync(int projectId, CancellationToken ct = default)
    {
        var project = await LoadProjectAsync(projectId, ct);
        if (project is null)
            throw new NotFoundException("Project not found.");

        return EvaluateReadiness(project);
    }

    public async Task<(byte[] Pdf, string FileName)> GenerateAsync(int projectId, CancellationToken ct = default)
    {
        var project = await LoadProjectAsync(projectId, ct);
        if (project is null)
            throw new NotFoundException("Project not found.");

        var readiness = EvaluateReadiness(project);
        if (!readiness.CanGenerate)
            throw new ConflictException(
                readiness.Message
                ?? "Не всі матеріали закуплені та розподілені по партіях.");

        // Fetch only missing Goverla rates; keep frozen values on regenerate.
        // Manual mode skips Goverla and requires the admin-entered rates.
        await _projectCurrency.EnsureExchangeRatesAsync(projectId, forceRefresh: false, ct);
        project = await LoadProjectAsync(projectId, ct)
            ?? throw new NotFoundException("Project not found.");
        EnsureManualRatesPresent(project);

        var settings = await _db.AppSettings.AsNoTracking().FirstOrDefaultAsync(s => s.Id == 1, ct);
        var companyTitle = !string.IsNullOrWhiteSpace(settings?.CompanyName) ? settings.CompanyName : "SELLA SOLAR";
        var sellerLines = BuildSellerLines(settings);

        var projectCurrency = Currencies.Normalize(project.Currency!);
        var equipmentLines = BuildEquipmentLines(project, projectCurrency);
        var workLines = BuildWorkLines(project, projectCurrency);
        var allLines = equipmentLines.Concat(workLines).ToList();
        var rates = project.ProjectExchangeRates
            .ToDictionary(
                r => Currencies.Normalize(r.FromCurrency),
                r => r.Rate,
                StringComparer.OrdinalIgnoreCase);
        var equivalent = BuildEquivalent(
            allLines,
            project.ProjectPayments,
            projectCurrency,
            rates,
            project.ProjectExchangeRates,
            project.UseManualExchangeRates);
        var paymentSummary = BuildPaymentSummary(
            project.ProjectPayments,
            allLines,
            projectCurrency,
            rates,
            equivalent.TotalInProjectCurrency);
        var generatedAt = DateTime.Now;
        var logoPath = ResolveLogoPath();
        var installationWarrantyYears = settings?.InstallationWarrantyYears > 0
            ? settings.InstallationWarrantyYears
            : 1;
        var pdf = BuildPdf(
            project,
            equipmentLines,
            workLines,
            generatedAt,
            logoPath,
            companyTitle,
            sellerLines,
            settings?.SellerName,
            equivalent,
            paymentSummary,
            installationWarrantyYears);
        var safeName = SanitizeFileName(project.Name);
        var fileName = $"akt-{safeName}-{generatedAt:yyyyMMdd}.pdf";
        return (pdf, fileName);
    }

    public async Task<(byte[] Pdf, string FileName)> GenerateSampleAsync(
        UpdateAppSettingsRequest? overrideSettings = null,
        CancellationToken ct = default)
    {
        var settings = await _db.AppSettings.AsNoTracking().FirstOrDefaultAsync(s => s.Id == 1, ct);

        var companyTitle = !string.IsNullOrWhiteSpace(overrideSettings?.CompanyName)
            ? overrideSettings.CompanyName
            : (!string.IsNullOrWhiteSpace(settings?.CompanyName) ? settings.CompanyName : "SELLA SOLAR");

        var currency = !string.IsNullOrWhiteSpace(overrideSettings?.Currency)
            ? overrideSettings.Currency
            : (settings?.Currency ?? "USD");

        var sellerLines = overrideSettings is not null
            ? BuildSellerLinesFromRequest(overrideSettings)
            : BuildSellerLines(settings);

        var logoPath = ResolveLogoPath();

        var sampleProject = new Project
        {
            Id = 2,
            Name = "Сонячна електростанція 30 кВт",
            CustomerName = "ТОВ «Сонячний Офіс»",
            Address = "м. Київ, вул. Нижній Вал, 5",
            CustomerPhone = "0441112233",
            Status = ProjectStatuses.Completed,
            CreatedAt = DateTime.Now.AddDays(-14),
            UpdatedAt = DateTime.Now
        };

        var sampleCurrency = Currencies.Normalize(currency);
        var sampleEquipment = new List<ReportLine>
        {
            new("Сонячна панель 400Вт", 5500m, 36m, "шт", 198000m, sampleCurrency),
            new("Інвертор 5кВт", 20000m, 2m, "шт", 40000m, sampleCurrency)
        };
        var sampleWorks = new List<ReportLine>
        {
            new("Монтаж каркасу. Встановлення сонячних модулів.", 950m, 1m, string.Empty, 950m, sampleCurrency),
            new("Встановлення та підключення інвертора.", 300m, 1m, string.Empty, 300m, sampleCurrency)
        };
        var sampleAll = sampleEquipment.Concat(sampleWorks).ToList();
        var sampleTotal = sampleAll.Sum(l => l.Total);

        var generatedAt = DateTime.Now;
        var sampleEquivalent = new ReportEquivalent(
            sampleCurrency,
            sampleTotal,
            Array.Empty<ReportRateLine>(),
            IsSameAsLineCurrencies: true,
            UseManualExchangeRates: false);
        var samplePayments = new ReportPaymentSummary(
            DisplayCurrency: sampleCurrency,
            TotalPaid: 0m,
            Remaining: sampleTotal,
            HasOverpayment: false);
        var installationWarrantyYears = overrideSettings?.InstallationWarrantyYears > 0
            ? overrideSettings.InstallationWarrantyYears
            : (settings?.InstallationWarrantyYears > 0 ? settings.InstallationWarrantyYears : 1);
        var pdf = BuildPdf(
            sampleProject,
            sampleEquipment,
            sampleWorks,
            generatedAt,
            logoPath,
            companyTitle,
            sellerLines,
            overrideSettings?.SellerName ?? settings?.SellerName,
            sampleEquivalent,
            samplePayments,
            installationWarrantyYears);
        return (pdf, "akt-sample.pdf");
    }

    private static IReadOnlyList<string> BuildSellerLinesFromRequest(UpdateAppSettingsRequest request)
    {
        var list = new List<string>();
        if (!string.IsNullOrWhiteSpace(request.SellerName)) list.Add(request.SellerName.Trim());
        if (!string.IsNullOrWhiteSpace(request.BankName)) list.Add(request.BankName.Trim());
        if (!string.IsNullOrWhiteSpace(request.Iban)) list.Add($"IBAN: {request.Iban.Trim()}");
        if (!string.IsNullOrWhiteSpace(request.Edrpou)) list.Add($"ЄДРПОУ: {request.Edrpou.Trim()}");
        if (!string.IsNullOrWhiteSpace(request.Mfo)) list.Add($"МФО: {request.Mfo.Trim()}");
        if (!string.IsNullOrWhiteSpace(request.Phone)) list.Add($"тел. {request.Phone.Trim()}");
        if (!string.IsNullOrWhiteSpace(request.Address)) list.Add(request.Address.Trim());
        if (!string.IsNullOrWhiteSpace(request.Email)) list.Add($"e.mail: {request.Email.Trim()}");

        return list.Count > 0 ? list : DefaultSellerLines;
    }

    private async Task<Project?> LoadProjectAsync(int projectId, CancellationToken ct) =>
        await _db.Projects
            .AsNoTracking()
            .Include(p => p.ProjectItems).ThenInclude(i => i.WarehouseItem)
            .Include(p => p.ProjectItems).ThenInclude(i => i.WarehouseUnits)
            .Include(p => p.ProjectItems).ThenInclude(i => i.ProjectItemLotAllocations)
                .ThenInclude(a => a.WarehouseStockLot)
            .Include(p => p.ProjectExpenses)
            .Include(p => p.ProjectPayments)
            .Include(p => p.ProjectExchangeRates)
            .FirstOrDefaultAsync(p => p.Id == projectId, ct);

    private static ProjectReportReadinessDto EvaluateReadiness(Project project)
    {
        if (project.Status != ProjectStatuses.InProgress
            && project.Status != ProjectStatuses.Completed)
        {
            return new ProjectReportReadinessDto(
                false,
                "Акт можна згенерувати лише для проєкту в статусі «У роботі» або «Завершено».",
                Array.Empty<ProjectReportBlockingItemDto>());
        }

        if (string.IsNullOrWhiteSpace(project.Currency) || !Currencies.IsSupported(project.Currency))
        {
            return new ProjectReportReadinessDto(
                false,
                "Оберіть валюту проєкту для акту (і збережіть курси з Говерли за потреби).",
                Array.Empty<ProjectReportBlockingItemDto>());
        }

        var blockingAllocation = new List<ProjectReportBlockingItemDto>();
        var blockingSellPrice = new List<ProjectReportBlockingItemDto>();
        var blockingCurrency = new List<ProjectReportBlockingItemDto>();
        var blockingSerialNumbers = new List<ProjectReportBlockingItemDto>();

        foreach (var item in project.ProjectItems.OrderBy(i => i.Id))
        {
            var name = item.WarehouseItem?.Name
                ?? item.RequestedName
                ?? $"#{item.Id}";
            ProjectReportBlockingItemDto Blocking(string reason) =>
                new(name, item.Id, item.WarehouseItemId, reason);

            if (item.WarehouseItemId is null)
            {
                if (item.NeedsPurchase || item.QuantityToPurchase > 0)
                    blockingAllocation.Add(Blocking("allocation"));
                continue;
            }

            var allocated = item.ProjectItemLotAllocations?.Sum(a => a.Quantity) ?? 0m;
            if (allocated < item.QuantityNeeded
                || item.QuantityFromStock < item.QuantityNeeded
                || item.NeedsPurchase
                || item.QuantityToPurchase > 0)
            {
                blockingAllocation.Add(Blocking("allocation"));
                continue;
            }

            var missingSell = item.ProjectItemLotAllocations?
                .Any(a => a.Quantity > 0 && a.WarehouseStockLot?.UnitSellPrice is null) == true;
            if (missingSell)
                blockingSellPrice.Add(Blocking("sellPrice"));

            if (string.IsNullOrWhiteSpace(item.WarehouseItem?.Currency)
                || !Currencies.IsSupported(item.WarehouseItem.Currency))
                blockingCurrency.Add(Blocking("currency"));

            if (item.WarehouseItem?.TrackSerialNumber == true)
            {
                var requiredSerialCount = (int)decimal.Truncate(item.QuantityNeeded);
                var assignedUnits = (item.WarehouseUnits ?? Array.Empty<WarehouseUnit>())
                    .OrderBy(u => u.Id)
                    .ToList();
                if (item.QuantityNeeded != requiredSerialCount
                    || assignedUnits.Count < requiredSerialCount
                    || assignedUnits.Take(requiredSerialCount).Any(u => string.IsNullOrWhiteSpace(u.SerialNumber)))
                    blockingSerialNumbers.Add(Blocking("serialNumber"));
            }
        }

        if (blockingAllocation.Count > 0)
        {
            return new ProjectReportReadinessDto(
                false,
                "Не всі матеріали закуплені та розподілені по партіях. Завершіть закупівлю й розподіл, щоб згенерувати акт.",
                blockingAllocation);
        }

        if (blockingSellPrice.Count > 0)
        {
            return new ProjectReportReadinessDto(
                false,
                "Не для всіх розподілених партій вказано ціну продажу. Додайте ціну продажу в картці складу, щоб згенерувати акт.",
                blockingSellPrice);
        }

        if (blockingCurrency.Count > 0)
        {
            return new ProjectReportReadinessDto(
                false,
                "Не для всіх матеріалів складу вказано валюту. Вкажіть валюту в картці складу.",
                blockingCurrency);
        }

        if (blockingSerialNumbers.Count > 0)
        {
            return new ProjectReportReadinessDto(
                false,
                "Вкажіть серійні номери для всіх одиниць товарів, що відстежуються за серійними номерами, щоб згенерувати акт.",
                blockingSerialNumbers);
        }

        if (project.ProjectExpenses.Any(e =>
                string.IsNullOrWhiteSpace(e.Currency) || !Currencies.IsSupported(e.Currency)))
        {
            return new ProjectReportReadinessDto(
                false,
                "Не для всіх виконаних робіт вказано валюту. Відкрийте вкладку «Фінанси» і вкажіть валюту.",
                Array.Empty<ProjectReportBlockingItemDto>());
        }

        if (project.ProjectPayments.Any(p =>
                string.IsNullOrWhiteSpace(p.Currency) || !Currencies.IsSupported(p.Currency)))
        {
            return new ProjectReportReadinessDto(
                false,
                "Не для всіх оплат вказано валюту. Відкрийте вкладку «Фінанси» і вкажіть валюту.",
                Array.Empty<ProjectReportBlockingItemDto>());
        }

        if (project.UseManualExchangeRates && !string.IsNullOrWhiteSpace(project.Currency))
        {
            var projectCurrency = Currencies.Normalize(project.Currency);
            var needed = ProjectCurrencyService.CollectNeededFromCurrencies(project, projectCurrency);
            var saved = project.ProjectExchangeRates
                .Select(r => Currencies.Normalize(r.FromCurrency))
                .ToHashSet(StringComparer.OrdinalIgnoreCase);
            if (needed.Any(c => !saved.Contains(c)))
            {
                return new ProjectReportReadinessDto(
                    false,
                    "Увімкнено свій курс. Вкажіть курс для кожної валюти матеріалів, робіт або оплат, відмінної від валюти акту.",
                    Array.Empty<ProjectReportBlockingItemDto>());
            }
        }

        return new ProjectReportReadinessDto(true, null, Array.Empty<ProjectReportBlockingItemDto>());
    }

    private static void EnsureManualRatesPresent(Project project)
    {
        if (!project.UseManualExchangeRates || string.IsNullOrWhiteSpace(project.Currency))
            return;

        var projectCurrency = Currencies.Normalize(project.Currency);
        var needed = ProjectCurrencyService.CollectNeededFromCurrencies(project, projectCurrency);
        var saved = project.ProjectExchangeRates
            .Select(r => Currencies.Normalize(r.FromCurrency))
            .ToHashSet(StringComparer.OrdinalIgnoreCase);
        if (needed.Any(c => !saved.Contains(c)))
            throw new ValidationException(
                "Увімкнено свій курс. Вкажіть курс для кожної валюти матеріалів, робіт або оплат, відмінної від валюти акту.");
    }

    private static IReadOnlyList<ReportLine> BuildEquipmentLines(Project project, string projectCurrency)
    {
        var lines = new List<ReportLine>();

        foreach (var item in project.ProjectItems
                     .Where(i => i.WarehouseItemId is not null)
                     .OrderBy(i => i.Id))
        {
            var qty = item.QuantityNeeded;
            var total = item.ProjectItemLotAllocations is { Count: > 0 }
                ? item.ProjectItemLotAllocations.Sum(a =>
                    a.Quantity * (a.WarehouseStockLot.UnitSellPrice ?? 0m))
                : item.SellFromStock ?? 0m;
            var unitPrice = qty > 0 ? Math.Round(total / qty, 2, MidpointRounding.AwayFromZero) : 0m;
            var unit = item.WarehouseItem?.Unit ?? string.Empty;
            var name = item.WarehouseItem?.Name ?? item.RequestedName ?? $"#{item.Id}";
            var currency = Currencies.IsSupported(item.WarehouseItem?.Currency)
                ? Currencies.Normalize(item.WarehouseItem!.Currency!)
                : projectCurrency;

            lines.Add(new ReportLine(name, unitPrice, qty, unit, total, currency));
        }

        return lines;
    }

    private static IReadOnlyList<ReportLine> BuildWorkLines(Project project, string projectCurrency)
    {
        var lines = new List<ReportLine>();

        foreach (var expense in project.ProjectExpenses.OrderBy(e => e.Id))
        {
            var currency = Currencies.IsSupported(expense.Currency)
                ? Currencies.Normalize(expense.Currency)
                : projectCurrency;
            lines.Add(new ReportLine(
                expense.Category,
                expense.Amount,
                1,
                string.Empty,
                expense.Amount,
                currency));
        }

        return lines;
    }

    private static ReportEquivalent BuildEquivalent(
        IReadOnlyList<ReportLine> lines,
        ICollection<ProjectPayment> payments,
        string projectCurrency,
        IReadOnlyDictionary<string, decimal> rates,
        ICollection<ProjectExchangeRate> rateRows,
        bool useManualExchangeRates)
    {
        var total = 0m;
        foreach (var line in lines)
        {
            total += ProjectCurrencyService.ConvertToProjectCurrency(
                line.Total,
                line.Currency,
                projectCurrency,
                rates);
        }

        var usedFrom = lines
            .Select(l => Currencies.Normalize(l.Currency))
            .Concat(payments
                .Where(p => Currencies.IsSupported(p.Currency))
                .Select(p => Currencies.Normalize(p.Currency)))
            .Where(c => !string.Equals(c, projectCurrency, StringComparison.OrdinalIgnoreCase))
            .Distinct(StringComparer.OrdinalIgnoreCase)
            .ToHashSet(StringComparer.OrdinalIgnoreCase);

        var allowedRatePairs = new HashSet<string>(StringComparer.OrdinalIgnoreCase)
        {
            "USD:EUR",
            "USD:UAH",
            "EUR:USD",
            "EUR:UAH"
        };
        var rateLines = new List<ReportRateLine>();
        foreach (var row in rateRows
                     .Where(r => usedFrom.Contains(Currencies.Normalize(r.FromCurrency)))
                     .OrderBy(r => r.FromCurrency))
        {
            var from = Currencies.Normalize(row.FromCurrency);
            var directPair = $"{from}:{projectCurrency}";
            if (allowedRatePairs.Contains(directPair))
            {
                rateLines.Add(new ReportRateLine(from, projectCurrency, row.Rate, row.RateDate));
                continue;
            }

            var inversePair = $"{projectCurrency}:{from}";
            if (row.Rate > 0 && allowedRatePairs.Contains(inversePair))
                rateLines.Add(new ReportRateLine(projectCurrency, from, 1m / row.Rate, row.RateDate));
        }

        var same = lines.Count == 0
            || lines.All(l =>
                string.Equals(l.Currency, projectCurrency, StringComparison.OrdinalIgnoreCase));

        return new ReportEquivalent(projectCurrency, total, rateLines, same, useManualExchangeRates);
    }

    private static ReportPaymentSummary BuildPaymentSummary(
        ICollection<ProjectPayment> payments,
        IReadOnlyList<ReportLine> allLines,
        string projectCurrency,
        IReadOnlyDictionary<string, decimal> rates,
        decimal totalInProjectCurrency)
    {
        var lineCurrencies = allLines
            .Select(l => Currencies.Normalize(l.Currency))
            .Distinct(StringComparer.OrdinalIgnoreCase)
            .ToList();
        var paymentCurrencies = payments
            .Where(p => Currencies.IsSupported(p.Currency))
            .Select(p => Currencies.Normalize(p.Currency))
            .Distinct(StringComparer.OrdinalIgnoreCase)
            .ToList();

        var singleSharedCurrency =
            lineCurrencies.Count == 1
            && (paymentCurrencies.Count == 0
                || (paymentCurrencies.Count == 1
                    && string.Equals(paymentCurrencies[0], lineCurrencies[0], StringComparison.OrdinalIgnoreCase)))
                ? lineCurrencies[0]
                : null;

        if (singleSharedCurrency is not null)
        {
            var totalNative = allLines.Sum(l => l.Total);
            var paidNative = payments.Sum(p => p.Amount);
            var diff = totalNative - paidNative;
            return new ReportPaymentSummary(
                DisplayCurrency: singleSharedCurrency,
                TotalPaid: paidNative,
                Remaining: Math.Abs(diff),
                HasOverpayment: diff < 0);
        }

        var paidInProject = 0m;
        foreach (var payment in payments)
        {
            var from = Currencies.IsSupported(payment.Currency)
                ? Currencies.Normalize(payment.Currency)
                : projectCurrency;
            paidInProject += ProjectCurrencyService.ConvertToProjectCurrency(
                payment.Amount,
                from,
                projectCurrency,
                rates);
        }

        var diffProject = totalInProjectCurrency - paidInProject;
        return new ReportPaymentSummary(
            DisplayCurrency: projectCurrency,
            TotalPaid: paidInProject,
            Remaining: Math.Abs(diffProject),
            HasOverpayment: diffProject < 0);
    }

    private string? ResolveLogoPath()
    {
        var staticPath = Path.Combine(
            _env.ContentRootPath,
            "wwwroot",
            "assets",
            "sella-solar-logo.png");
        return File.Exists(staticPath) ? staticPath : null;
    }

    private static IReadOnlyList<string> BuildSellerLines(AppSetting? settings)
    {
        if (settings is null) return DefaultSellerLines;

        var list = new List<string>();
        if (!string.IsNullOrWhiteSpace(settings.SellerName)) list.Add(settings.SellerName);
        if (!string.IsNullOrWhiteSpace(settings.BankName)) list.Add(settings.BankName);
        if (!string.IsNullOrWhiteSpace(settings.Iban)) list.Add($"IBAN: {settings.Iban}");
        if (!string.IsNullOrWhiteSpace(settings.Edrpou)) list.Add($"ЄДРПОУ: {settings.Edrpou}");
        if (!string.IsNullOrWhiteSpace(settings.Mfo)) list.Add($"МФО: {settings.Mfo}");
        if (!string.IsNullOrWhiteSpace(settings.Phone)) list.Add($"тел. {settings.Phone}");
        if (!string.IsNullOrWhiteSpace(settings.Address)) list.Add(settings.Address);
        if (!string.IsNullOrWhiteSpace(settings.Email)) list.Add($"e.mail: {settings.Email}");

        return list.Count > 0 ? list : DefaultSellerLines;
    }

    private static byte[] BuildPdf(
        Project project,
        IReadOnlyList<ReportLine> equipmentLines,
        IReadOnlyList<ReportLine> workLines,
        DateTime generatedAt,
        string? logoPath,
        string companyTitle,
        IReadOnlyList<string> sellerLines,
        string? sellerName,
        ReportEquivalent equivalent,
        ReportPaymentSummary paymentSummary,
        int installationWarrantyYears)
    {
        QuestPDF.Settings.License = LicenseType.Community;

        var brand = Color.FromHex(BrandOrange);
        var sectionBg = "#DCDCDC";
        var tableHeaderBg = "#BFBFBF";
        var softLine = "#F3C39E";
        var allLines = equipmentLines.Concat(workLines).ToList();
        var lineCurrencies = allLines
            .Select(l => Currencies.Normalize(l.Currency))
            .Distinct(StringComparer.OrdinalIgnoreCase)
            .ToList();
        var singleLineCurrency = lineCurrencies.Count == 1 ? lineCurrencies[0] : null;
        var commissionDate = ResolveCommissionDate(project, generatedAt);
        var warrantyEnd = commissionDate.AddYears(installationWarrantyYears);
        var warrantyLines = BuildWarrantyLines(project, commissionDate);
        var sellerSignatureName = FormatSignatureName(sellerName);
        var customerSignatureName = FormatSignatureName(project.CustomerName);
        var sectionNumber = 1;

        return Document.Create(container =>
        {
            container.Page(page =>
            {
                page.Size(PageSizes.A4);
                page.MarginHorizontal(36);
                page.MarginVertical(28);
                page.DefaultTextStyle(x => x.FontFamily("Lato").FontSize(9).FontColor(Colors.Black));

                page.Content().Column(col =>
                {
                    // Brand header
                    col.Item().Row(row =>
                    {
                        row.RelativeItem().AlignMiddle().AlignCenter().Column(headerCol =>
                        {
                            headerCol.Item().AlignCenter().Text(companyTitle)
                                .FontSize(26)
                                .Bold()
                                .FontColor(brand);

                            headerCol.Item().PaddingTop(2).AlignCenter().Text(
                                    $"АКТ ПРИЙМАННЯ-ПЕРЕДАЧІ ОБЛАДНАННЯ\nТА ВИКОНАНИХ РОБІТ №{project.Id}")
                                .FontSize(10.5f)
                                .Bold()
                                .AlignCenter();

                            headerCol.Item().PaddingTop(2).AlignCenter()
                                .Text(commissionDate.ToString("dd.MM.yyyy", Uk))
                                .FontSize(9.5f)
                                .Bold();
                        });

                        if (logoPath is not null)
                        {
                            row.ConstantItem(52).AlignRight().AlignMiddle().Width(48).Image(logoPath);
                        }
                    });

                    col.Item().PaddingTop(6).PaddingBottom(10)
                        .LineHorizontal(1.25f)
                        .LineColor(softLine);

                    // 1. Parties
                    col.Item().Element(c => SectionHeader(c, $"{sectionNumber++}. СТОРОНИ ТА ОБ'ЄКТ", sectionBg));

                    col.Item().PaddingTop(6).Row(row =>
                    {
                        row.RelativeItem().PaddingRight(8).Column(left =>
                        {
                            left.Item().Text("ПРОДАВЕЦЬ/ВИКОНАВЕЦЬ")
                                .FontSize(9)
                                .Bold()
                                .FontColor(brand);

                            for (var i = 0; i < sellerLines.Count; i++)
                            {
                                var txt = left.Item().PaddingTop(1).Text(sellerLines[i]).FontSize(8.5f);
                                if (i == 0)
                                    txt.Bold();
                            }
                        });

                        row.RelativeItem().PaddingLeft(8).Column(right =>
                        {
                            right.Item().Text("КЛІЄНТ/ЗАМОВНИК")
                                .FontSize(9)
                                .Bold()
                                .FontColor(brand);

                            right.Item().PaddingTop(1).Text(project.CustomerName).FontSize(8.5f).Bold();

                            if (!string.IsNullOrWhiteSpace(project.Address))
                                right.Item().PaddingTop(1).Text(project.Address).FontSize(8.5f);

                            if (!string.IsNullOrWhiteSpace(project.CustomerPhone))
                                right.Item().PaddingTop(1).Text($"тел.{FormatPhone(project.CustomerPhone)}").FontSize(8.5f);
                        });
                    });

                    // 2. Equipment and materials
                    col.Item().PaddingTop(10)
                        .Element(c => SectionHeader(
                            c,
                            $"{sectionNumber++}. ПЕРЕДАНЕ ОБЛАДНАННЯ ТА МАТЕРІАЛИ",
                            sectionBg));

                    col.Item().PaddingTop(6).Element(c =>
                        RenderLinesTable(c, equipmentLines, tableHeaderBg, starWhenSingleUnit: false));

                    // 3. Completed works
                    if (workLines.Count > 0)
                    {
                        col.Item().PaddingTop(10)
                            .Element(c => SectionHeader(
                                c,
                                $"{sectionNumber++}. ВИКОНАНІ РОБОТИ",
                                sectionBg));

                        col.Item().PaddingTop(6).Element(c =>
                            RenderLinesTable(c, workLines, tableHeaderBg, starWhenSingleUnit: true));
                    }

                    // 4. Serials / warranty
                    if (warrantyLines.Count > 0)
                    {
                        col.Item().PaddingTop(10)
                            .Element(c => SectionHeader(c, $"{sectionNumber++}. СЕРІЙНІ НОМЕРИ ТА ГАРАНТІЯ", sectionBg));

                        col.Item().PaddingTop(6).Column(warranty =>
                        {
                            foreach (var line in warrantyLines)
                            {
                                warranty.Item().PaddingTop(2).Text(line).FontSize(8.5f);
                            }

                            warranty.Item().PaddingTop(2).Text(
                                    $"Гарантія на монтаж {FormatYears(installationWarrantyYears)}. ({FormatShortDate(commissionDate)} - {FormatShortDate(warrantyEnd)}) " +
                                    $"Введення в експлуатацію СЕС: {FormatCommissionDate(commissionDate)}")
                                .FontSize(8.5f);
                        });
                    }

                    // 5. Cost summary & payments
                    col.Item().PaddingTop(10)
                        .Element(c => SectionHeader(c, $"{sectionNumber++}. ВАРТІСТЬ ТА РОЗРАХУНКИ", sectionBg));

                    col.Item().PaddingTop(6).Table(table =>
                    {
                        table.ColumnsDefinition(columns =>
                        {
                            columns.RelativeColumn(3.2f);
                            columns.RelativeColumn(1.4f);
                        });

                        var totalRowCurrency = singleLineCurrency ?? equivalent.ProjectCurrency;
                        var totalRowValue = singleLineCurrency is not null
                            ? allLines.Sum(l => l.Total)
                            : equivalent.TotalInProjectCurrency;

                        table.Cell().Element(TotalHeaderCell)
                            .AlignCenter()
                            .Text("Загальна вартість обладнання та робіт")
                            .FontSize(9)
                            .Bold();
                        table.Cell().Element(TotalHeaderCell)
                            .AlignCenter()
                            .Text(FormatMoney(totalRowValue, Currencies.Symbol(totalRowCurrency)))
                            .FontSize(9.5f)
                            .Bold();

                        if (!equivalent.IsSameAsLineCurrencies || singleLineCurrency is null)
                        {
                            table.Cell().Element(SummaryCell)
                                .AlignCenter()
                                .Text($"Довідковий еквівалент ({Currencies.DisplayNameUk(equivalent.ProjectCurrency)})")
                                .FontSize(8.5f);
                            table.Cell().Element(SummaryCell)
                                .AlignCenter()
                                .Text(FormatMoney(
                                    equivalent.TotalInProjectCurrency,
                                    Currencies.Symbol(equivalent.ProjectCurrency)))
                                .FontSize(9)
                                .Bold();
                        }

                        if (paymentSummary.TotalPaid > 0)
                        {
                            var paySymbol = Currencies.Symbol(paymentSummary.DisplayCurrency);
                            table.Cell().Element(SummaryCell)
                                .AlignCenter()
                                .Text("Отриманий аванс / передоплата")
                                .FontSize(8.5f);
                            table.Cell().Element(SummaryCell)
                                .AlignCenter()
                                .Text(FormatMoney(paymentSummary.TotalPaid, paySymbol))
                                .FontSize(9);

                            var balanceLabel = paymentSummary.HasOverpayment
                                ? "ПЕРЕПЛАТА (ДО ПОВЕРНЕННЯ)"
                                : "ЗАЛИШОК ДО ОПЛАТИ";
                            table.Cell().Element(SummaryCell)
                                .AlignCenter()
                                .Text(balanceLabel)
                                .FontSize(9)
                                .Bold();
                            table.Cell().Element(SummaryCell)
                                .AlignCenter()
                                .Text(FormatMoney(paymentSummary.Remaining, paySymbol))
                                .FontSize(9.5f)
                                .Bold();
                        }

                        IContainer TotalHeaderCell(IContainer c) => c
                            .Border(0.6f)
                            .BorderColor(Colors.Black)
                            .Background(tableHeaderBg)
                            .PaddingVertical(5)
                            .PaddingHorizontal(6);

                        static IContainer SummaryCell(IContainer c) => c
                            .Border(0.6f)
                            .BorderColor(Colors.Black)
                            .PaddingVertical(5)
                            .PaddingHorizontal(6);
                    });

                    if (equivalent.Rates.Count > 0)
                    {
                        col.Item().PaddingTop(6).Column(ratesCol =>
                        {
                            ratesCol.Item().Text(text =>
                            {
                                text.DefaultTextStyle(x => x.FontSize(8).Bold());
                                if (equivalent.UseManualExchangeRates)
                                {
                                    text.Span("Курси валют:");
                                }
                                else
                                {
                                    text.Span("Курси валют (купівля, ");
                                    text.Span("Говерла")
                                        .FontColor(Colors.Blue.Medium)
                                        .Underline();
                                    text.Span("):");
                                }
                            });
                            foreach (var rate in equivalent.Rates)
                            {
                                ratesCol.Item().PaddingTop(2)
                                    .Text(FormatRateLine(rate))
                                    .FontSize(8);
                            }
                        });
                    }

                    // 6. Acceptance
                    col.Item().PaddingTop(12)
                        .Element(c => SectionHeader(c, $"{sectionNumber}. ПІДТВЕРДЖЕННЯ ПРИЙМАННЯ", sectionBg));

                    col.Item().PaddingTop(6).Text(AcceptanceText).FontSize(8.5f).LineHeight(1.3f);

                    col.Item().PaddingTop(36).Row(row =>
                    {
                        row.RelativeItem().Column(sigLeft =>
                        {
                            sigLeft.Item().Text("ПРОДАВЕЦЬ/ВИКОНАВЕЦЬ")
                                .FontSize(9.5f)
                                .Bold()
                                .FontColor(brand);
                            sigLeft.Item().PaddingTop(10)
                                .Text(string.IsNullOrWhiteSpace(sellerSignatureName)
                                    ? "____________________"
                                    : $"{sellerSignatureName} ____________________")
                                .FontSize(9)
                                .Bold();
                        });

                        row.RelativeItem().AlignRight().Column(sigRight =>
                        {
                            sigRight.Item().Text("ЗАМОВНИК")
                                .FontSize(9.5f)
                                .Bold()
                                .FontColor(brand);
                            sigRight.Item().PaddingTop(10)
                                .Text(string.IsNullOrWhiteSpace(customerSignatureName)
                                    ? "____________________"
                                    : $"{customerSignatureName} ____________________")
                                .FontSize(9)
                                .Bold();
                        });
                    });
                });
            });
        }).GeneratePdf();
    }

    private static void RenderLinesTable(
        IContainer container,
        IReadOnlyList<ReportLine> lines,
        string headerBg,
        bool starWhenSingleUnit)
    {
        container.Table(table =>
        {
            table.ColumnsDefinition(columns =>
            {
                columns.ConstantColumn(24);
                columns.RelativeColumn(3.6f);
                columns.RelativeColumn(1.05f);
                columns.RelativeColumn(0.85f);
                columns.RelativeColumn(1.1f);
            });

            table.Header(header =>
            {
                header.Cell().Element(HeaderCell).AlignCenter().Text("№").Bold();
                header.Cell().Element(HeaderCell).AlignCenter().Text("Найменування").Bold();
                header.Cell().Element(HeaderCell).AlignCenter().Text("Вартість").Bold();
                header.Cell().Element(HeaderCell).AlignCenter().Text("К-сть.").Bold();
                header.Cell().Element(HeaderCell).AlignCenter().Text("Сума").Bold();

                IContainer HeaderCell(IContainer c) => c
                    .Border(0.6f)
                    .BorderColor(Colors.Black)
                    .Background(headerBg)
                    .PaddingVertical(4)
                    .PaddingHorizontal(3)
                    .DefaultTextStyle(x => x.FontSize(8).FontColor(Colors.Black));
            });

            var index = 1;
            foreach (var line in lines)
            {
                var lineSymbol = Currencies.Symbol(line.Currency);
                var qtyText = starWhenSingleUnit && line.Quantity == 1m && string.IsNullOrWhiteSpace(line.Unit)
                    ? "*"
                    : FormatQty(line.Quantity, line.Unit);

                table.Cell().Element(BodyCell).AlignCenter().Text(index.ToString(Uk)).Bold();
                table.Cell().Element(BodyCell).Text(line.Name);
                table.Cell().Element(BodyCell).AlignCenter().Text(FormatMoney(line.UnitPrice, lineSymbol));
                table.Cell().Element(BodyCell).AlignCenter().Text(qtyText);
                table.Cell().Element(BodyCell).AlignCenter().Text(FormatMoney(line.Total, lineSymbol)).Bold();
                index++;
            }

            static IContainer BodyCell(IContainer c) => c
                .Border(0.6f)
                .BorderColor(Colors.Black)
                .PaddingVertical(3)
                .PaddingHorizontal(4)
                .DefaultTextStyle(x => x.FontSize(8));
        });
    }

    private static void SectionHeader(IContainer container, string title, string background)
    {
        container
            .Background(background)
            .PaddingVertical(4)
            .PaddingHorizontal(6)
            .Text(title)
            .FontSize(9.5f)
            .Bold();
    }

    private static string FormatSignatureName(string? fullName)
    {
        if (string.IsNullOrWhiteSpace(fullName))
            return string.Empty;

        var cleaned = fullName.Trim();
        foreach (var prefix in new[] { "ФОП ", "Фоп ", "фоп " })
        {
            if (cleaned.StartsWith(prefix, StringComparison.Ordinal))
            {
                cleaned = cleaned[prefix.Length..].Trim();
                break;
            }
        }

        // If already contains initials (e.g. "Карлічук Я.В."), keep as-is.
        if (cleaned.Contains('.'))
            return cleaned;

        var parts = cleaned.Split(' ', StringSplitOptions.RemoveEmptyEntries);
        if (parts.Length >= 2)
        {
            var initial = char.ToUpper(parts[1][0], Uk);
            return $"{parts[0]} {initial}.";
        }

        return cleaned;
    }

    private static string FormatMoney(decimal value, string symbol)
    {
        var formatted = value.ToString("#,##0.00", Uk);
        return symbol == "$" ? $"{formatted}$" : $"{formatted} {symbol}";
    }

    private static string FormatRateLine(ReportRateLine rate)
    {
        var rateText = rate.Rate.ToString("#,##0.####", Uk);
        var localDate = rate.RateDate.Kind == DateTimeKind.Utc
            ? rate.RateDate.ToLocalTime()
            : rate.RateDate;
        return $"• 1 {rate.FromCurrency} = {rateText} {rate.ToCurrency}  ·  станом на {localDate:dd.MM.yyyy}";
    }

    private static string FormatQty(decimal quantity, string unit)
    {
        var qty = quantity.ToString("0.##", Uk);
        if (string.IsNullOrWhiteSpace(unit) || unit.Equals("шт", StringComparison.OrdinalIgnoreCase))
            return qty;
        return unit is "м" or "м." ? $"{qty}{unit}" : $"{qty} {unit}";
    }

    private static IReadOnlyList<string> BuildWarrantyLines(Project project, DateTime commissionDate)
    {
        var lines = new List<string>();
        var items = project.ProjectItems ?? Array.Empty<ProjectItem>();
        foreach (var item in items.OrderBy(i => i.WarehouseItem?.Name ?? i.RequestedName))
        {
            var warehouse = item.WarehouseItem;
            if (warehouse is null || !warehouse.HasManufacturerWarranty || warehouse.WarrantyYears is not > 0)
                continue;

            var name = warehouse.Name;
            if (warehouse.HasManufacturerWarranty && warehouse.WarrantyYears is > 0)
            {
                var end = commissionDate.AddYears(warehouse.WarrantyYears.Value);
                lines.Add(
                    $"Гарантія від виробника на {name} — {FormatYears(warehouse.WarrantyYears.Value)}. " +
                    $"({FormatShortDate(commissionDate)} - {FormatShortDate(end)})");
            }

            if (!warehouse.TrackSerialNumber)
                continue;

            var serials = (item.WarehouseUnits ?? Array.Empty<WarehouseUnit>())
                .OrderBy(u => u.Id)
                .Select(u => u.SerialNumber)
                .ToList();
            var needed = (int)decimal.Truncate(item.QuantityNeeded);
            if (needed <= 0)
                needed = serials.Count;
            if (needed <= 0)
                needed = 1;

            for (var i = 0; i < needed; i++)
            {
                var serial = i < serials.Count && !string.IsNullOrWhiteSpace(serials[i])
                    ? serials[i]
                    : "________________";
                var suffix = needed > 1 ? $" {i + 1}" : string.Empty;
                lines.Add($"Серійний номер {name}{suffix}: {serial}");
            }
        }

        return lines;
    }

    private static string FormatYears(int years)
    {
        var n = Math.Abs(years) % 100;
        var n1 = n % 10;
        if (n is > 10 and < 20)
            return $"{years} років";
        if (n1 == 1)
            return $"{years} рік";
        if (n1 is >= 2 and <= 4)
            return $"{years} роки";
        return $"{years} років";
    }

    private static DateTime ResolveCommissionDate(Project project, DateTime today)
    {
        if (project.Status == ProjectStatuses.Completed && project.EndDate is not null)
            return project.EndDate.Value.Date;

        return today.Date;
    }

    private static string FormatShortDate(DateTime date) => date.ToString("dd.MM.yyyy", Uk);

    private static string FormatCommissionDate(DateTime date)
    {
        var month = UkMonthsTitle[date.Month - 1];
        return $"{date.Day} {month} {date.Year}р.";
    }

    private static string FormatPhone(string phone)
    {
        var digits = new string(phone.Where(char.IsDigit).ToArray());
        if (digits.Length == 10)
            return $"{digits[..3]} {digits[3..5]} {digits[5..7]} {digits[7..]}";
        if (digits.Length == 12 && digits.StartsWith("38", StringComparison.Ordinal))
            return $"{digits[2..5]} {digits[5..7]} {digits[7..9]} {digits[9..]}";
        return phone;
    }

    private static string SanitizeFileName(string name)
    {
        var invalid = Path.GetInvalidFileNameChars();
        var cleaned = new string(name.Select(ch => invalid.Contains(ch) ? '-' : ch).ToArray()).Trim();
        return string.IsNullOrWhiteSpace(cleaned) ? "project" : cleaned;
    }

    private sealed record ReportLine(
        string Name,
        decimal UnitPrice,
        decimal Quantity,
        string Unit,
        decimal Total,
        string Currency);

    private sealed record ReportRateLine(
        string FromCurrency,
        string ToCurrency,
        decimal Rate,
        DateTime RateDate);

    private sealed record ReportEquivalent(
        string ProjectCurrency,
        decimal TotalInProjectCurrency,
        IReadOnlyList<ReportRateLine> Rates,
        bool IsSameAsLineCurrencies,
        bool UseManualExchangeRates);

    private sealed record ReportPaymentSummary(
        string DisplayCurrency,
        decimal TotalPaid,
        decimal Remaining,
        bool HasOverpayment);
}

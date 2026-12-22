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
        var lines = BuildLines(project, projectCurrency);
        var rates = project.ProjectExchangeRates
            .ToDictionary(
                r => Currencies.Normalize(r.FromCurrency),
                r => r.Rate,
                StringComparer.OrdinalIgnoreCase);
        var equivalent = BuildEquivalent(
            lines,
            projectCurrency,
            rates,
            project.ProjectExchangeRates,
            project.UseManualExchangeRates);
        var generatedAt = DateTime.Now;
        var logoPath = ResolveLogoPath();
        var installationWarrantyYears = settings?.InstallationWarrantyYears > 0
            ? settings.InstallationWarrantyYears
            : 1;
        var pdf = BuildPdf(
            project,
            lines,
            generatedAt,
            logoPath,
            companyTitle,
            sellerLines,
            equivalent,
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
        var sampleLines = new List<ReportLine>
        {
            new("Сонячна панель 400Вт", 5500m, 36m, "шт", 198000m, sampleCurrency),
            new("Інвертор 5кВт", 20000m, 2m, "шт", 40000m, sampleCurrency)
        };

        var generatedAt = DateTime.Now;
        var sampleEquivalent = new ReportEquivalent(
            Currencies.Normalize(currency),
            sampleLines.Sum(l => l.Total),
            Array.Empty<ReportRateLine>(),
            IsSameAsLineCurrencies: true,
            UseManualExchangeRates: false);
        var installationWarrantyYears = overrideSettings?.InstallationWarrantyYears > 0
            ? overrideSettings.InstallationWarrantyYears
            : (settings?.InstallationWarrantyYears > 0 ? settings.InstallationWarrantyYears : 1);
        var pdf = BuildPdf(
            sampleProject,
            sampleLines,
            generatedAt,
            logoPath,
            companyTitle,
            sellerLines,
            sampleEquivalent,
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

        if (project.ProjectExpenses.Any(e =>
                string.IsNullOrWhiteSpace(e.Currency) || !Currencies.IsSupported(e.Currency)))
        {
            return new ProjectReportReadinessDto(
                false,
                "Не для всіх виконаних робіт вказано валюту. Відкрийте вкладку «Витрати» і вкажіть валюту.",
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
                    "Увімкнено свій курс. Вкажіть курс для кожної валюти матеріалів або виконаних робіт, відмінної від валюти акту.",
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
                "Увімкнено свій курс. Вкажіть курс для кожної валюти матеріалів або виконаних робіт, відмінної від валюти акту.");
    }

    private static IReadOnlyList<ReportLine> BuildLines(Project project, string projectCurrency)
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
            var currency = Currencies.Normalize(item.WarehouseItem!.Currency!);

            lines.Add(new ReportLine(name, unitPrice, qty, unit, total, currency));
        }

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
            .Where(c => !string.Equals(c, projectCurrency, StringComparison.OrdinalIgnoreCase))
            .Distinct(StringComparer.OrdinalIgnoreCase)
            .ToHashSet(StringComparer.OrdinalIgnoreCase);

        var rateLines = rateRows
            .Where(r => usedFrom.Contains(Currencies.Normalize(r.FromCurrency)))
            .OrderBy(r => r.FromCurrency)
            .Select(r => new ReportRateLine(
                Currencies.Normalize(r.FromCurrency),
                projectCurrency,
                r.Rate,
                r.RateDate))
            .ToList();

        var same = lines.Count == 0
            || lines.All(l =>
                string.Equals(l.Currency, projectCurrency, StringComparison.OrdinalIgnoreCase));

        return new ReportEquivalent(projectCurrency, total, rateLines, same, useManualExchangeRates);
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
        IReadOnlyList<ReportLine> lines,
        DateTime generatedAt,
        string? logoPath,
        string companyTitle,
        IReadOnlyList<string> sellerLines,
        ReportEquivalent equivalent,
        int installationWarrantyYears)
    {
        QuestPDF.Settings.License = LicenseType.Community;

        var brand = Color.FromHex(BrandOrange);
        var sectionBg = Colors.Grey.Lighten3;
        var lineCurrencies = lines
            .Select(l => Currencies.Normalize(l.Currency))
            .Distinct(StringComparer.OrdinalIgnoreCase)
            .ToList();
        var singleLineCurrency = lineCurrencies.Count == 1 ? lineCurrencies[0] : null;
        var commissionDate = ResolveCommissionDate(project, generatedAt);
        var warrantyEnd = commissionDate.AddYears(installationWarrantyYears);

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

                            headerCol.Item().PaddingTop(4).AlignCenter().Text(
                                    $"АКТ ПРИЙМАННЯ-ПЕРЕДАЧІ ОБЛАДНАННЯ\nТА ВИКОНАНИХ РОБІТ №{project.Id}")
                                .FontSize(11)
                                .Bold()
                                .AlignCenter();
                        });

                        if (logoPath is not null)
                        {
                            row.ConstantItem(52).AlignRight().AlignMiddle().Width(48).Image(logoPath);
                        }
                    });

                    col.Item().PaddingTop(6).PaddingBottom(8)
                        .LineHorizontal(1.25f)
                        .LineColor(brand);

                    // 1. Parties
                    col.Item().Element(c => SectionHeader(c, "1. СТОРОНИ ТА ОБ'ЄКТ", sectionBg));

                    col.Item().PaddingTop(6).Row(row =>
                    {
                        row.RelativeItem().PaddingRight(8).Column(left =>
                        {
                            left.Item().Text("ПРОДАВЕЦЬ/ВИКОНАВЕЦЬ")
                                .FontSize(9)
                                .Bold()
                                .FontColor(brand);

                            foreach (var line in sellerLines)
                            {
                                left.Item().PaddingTop(1).Text(line).FontSize(8);
                            }
                        });

                        row.RelativeItem().PaddingLeft(8).Column(right =>
                        {
                            right.Item().Text("КЛІЄНТ/ЗАМОВНИК")
                                .FontSize(9)
                                .Bold()
                                .FontColor(brand);

                            right.Item().PaddingTop(1).Text(project.CustomerName).FontSize(8);

                            if (!string.IsNullOrWhiteSpace(project.Address))
                                right.Item().PaddingTop(1).Text(project.Address).FontSize(8);

                            if (!string.IsNullOrWhiteSpace(project.CustomerPhone))
                                right.Item().PaddingTop(1).Text($"тел.{FormatPhone(project.CustomerPhone)}").FontSize(8);
                        });
                    });

                    // 2. Equipment / works table
                    col.Item().PaddingTop(10)
                        .Element(c => SectionHeader(
                            c,
                            "2. ПЕРЕДАНЕ ОБЛАДНАННЯ ТА МАТЕРІАЛИ. ВИКОНАНІ РОБОТИ",
                            sectionBg));

                    col.Item().PaddingTop(6).Table(table =>
                    {
                        table.ColumnsDefinition(columns =>
                        {
                            columns.ConstantColumn(24);
                            columns.RelativeColumn(3.4f);
                            columns.RelativeColumn(1.1f);
                            columns.RelativeColumn(0.85f);
                            columns.RelativeColumn(1.15f);
                        });

                        table.Header(header =>
                        {
                            header.Cell().Element(HeaderCell).AlignCenter().Text("№").Bold();
                            header.Cell().Element(HeaderCell).Text("Найменування").Bold();
                            header.Cell().Element(HeaderCell).AlignCenter().Text("Ціна").Bold();
                            header.Cell().Element(HeaderCell).AlignCenter().Text("К-сть.").Bold();
                            header.Cell().Element(HeaderCell).AlignCenter().Text("Сума").Bold();

                            IContainer HeaderCell(IContainer c) => c
                                .Border(0.6f)
                                .BorderColor(Colors.Black)
                                .Background(sectionBg)
                                .PaddingVertical(4)
                                .PaddingHorizontal(3)
                                .DefaultTextStyle(x => x.FontSize(8).FontColor(Colors.Black));
                        });

                        var index = 1;
                        foreach (var line in lines)
                        {
                            var lineSymbol = Currencies.Symbol(line.Currency);
                            table.Cell().Element(BodyCell).AlignCenter().Text(index.ToString(Uk));
                            table.Cell().Element(BodyCell).Text(line.Name);
                            table.Cell().Element(BodyCell).AlignCenter().Text(FormatMoney(line.UnitPrice, lineSymbol));
                            table.Cell().Element(BodyCell).AlignCenter().Text(FormatQty(line.Quantity, line.Unit));
                            table.Cell().Element(BodyCell).AlignCenter().Text(FormatMoney(line.Total, lineSymbol));
                            index++;
                        }

                        static IContainer BodyCell(IContainer c) => c
                            .Border(0.6f)
                            .BorderColor(Colors.Black)
                            .PaddingVertical(3)
                            .PaddingHorizontal(3)
                            .DefaultTextStyle(x => x.FontSize(8));
                    });

                    // 3. Serials / warranty (hardcoded warranty; serials blank for now)
                    col.Item().PaddingTop(10)
                        .Element(c => SectionHeader(c, "3. СЕРІЙНІ НОМЕРИ ТА ГАРАНТІЯ", sectionBg));

                    col.Item().PaddingTop(6).Column(warranty =>
                    {
                        foreach (var line in BuildWarrantyLines(project, commissionDate))
                        {
                            warranty.Item().PaddingTop(2).Text(line).FontSize(8);
                        }

                        warranty.Item().PaddingTop(2).Text(
                                $"Гарантія на монтаж {FormatYears(installationWarrantyYears)}. ({FormatShortDate(commissionDate)} - {FormatShortDate(warrantyEnd)}) " +
                                $"Введення в експлуатацію СЕС: {FormatCommissionDate(commissionDate)}")
                            .FontSize(8);
                    });

                    // 4. Cost summary (total only)
                    col.Item().PaddingTop(10)
                        .Element(c => SectionHeader(c, "4. ВАРТІСТЬ ТА РОЗРАХУНКИ", sectionBg));

                    col.Item().PaddingTop(6).Table(table =>
                    {
                        table.ColumnsDefinition(columns =>
                        {
                            columns.RelativeColumn(3.2f);
                            columns.RelativeColumn(1.4f);
                        });

                        if (singleLineCurrency is not null)
                        {
                            var nativeTotal = lines.Sum(l => l.Total);
                            table.Cell().Element(SummaryLabelCell)
                                .Text("Загальна вартість обладнання та робіт")
                                .FontSize(8);
                            table.Cell().Element(SummaryValueCell)
                                .AlignRight()
                                .Text(FormatMoney(nativeTotal, Currencies.Symbol(singleLineCurrency)))
                                .FontSize(9)
                                .Bold();
                        }

                        if (!equivalent.IsSameAsLineCurrencies || singleLineCurrency is null)
                        {
                            table.Cell().Element(SummaryLabelCell)
                                .Text($"Еквівалент у {Currencies.DisplayNameUk(equivalent.ProjectCurrency)}")
                                .FontSize(8)
                                .Bold();
                            table.Cell().Element(SummaryValueCell)
                                .AlignRight()
                                .Text(FormatMoney(
                                    equivalent.TotalInProjectCurrency,
                                    Currencies.Symbol(equivalent.ProjectCurrency)))
                                .FontSize(9)
                                .Bold();
                        }

                        static IContainer SummaryLabelCell(IContainer c) => c
                            .Border(0.6f)
                            .BorderColor(Colors.Black)
                            .PaddingVertical(5)
                            .PaddingHorizontal(6);

                        static IContainer SummaryValueCell(IContainer c) => c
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

                    // 5. Acceptance
                    col.Item().PaddingTop(10)
                        .Element(c => SectionHeader(c, "5. ПІДТВЕРДЖЕННЯ ПРИЙМАННЯ", sectionBg));

                    col.Item().PaddingTop(6).Text(AcceptanceText).FontSize(8).LineHeight(1.25f);

                    col.Item().PaddingTop(18).Row(row =>
                    {
                        row.RelativeItem().Text("ПРОДАВЕЦЬ/ВИКОНАВЕЦЬ: ________________")
                            .FontSize(9)
                            .Bold();
                        row.RelativeItem().AlignRight().Text("ЗАМОВНИК: ________________")
                            .FontSize(9)
                            .Bold();
                    });
                });
            });
        }).GeneratePdf();
    }

    private static void SectionHeader(IContainer container, string title, string background)
    {
        container
            .Background(background)
            .Border(0.5f)
            .BorderColor(Colors.Grey.Medium)
            .PaddingVertical(4)
            .PaddingHorizontal(6)
            .Text(title)
            .FontSize(9)
            .Bold();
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
            if (warehouse is null)
                continue;
            if (!warehouse.TrackSerialNumber && !warehouse.HasManufacturerWarranty)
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

        if (lines.Count == 0)
        {
            lines.Add("Серійний номер інвертора: ________________");
            lines.Add("Серійний номер акумулятора: ________________");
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

    private static string FormatShortDate(DateTime date) => date.ToString("dd.MM.yy", Uk);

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
}

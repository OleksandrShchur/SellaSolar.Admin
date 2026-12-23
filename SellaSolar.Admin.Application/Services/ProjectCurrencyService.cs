using Microsoft.EntityFrameworkCore;
using SellaSolar.Admin.Application.Common;
using SellaSolar.Admin.Application.DTOs;
using SellaSolar.Admin.Data.Context;
using SellaSolar.Admin.Data.Entities;
using SellaSolar.Admin.Domain.Constants;

namespace SellaSolar.Admin.Application.Services;

public class ProjectCurrencyService
{
    public const string SourceGoverla = "Goverla";
    public const string SourceManual = "Manual";

    private readonly SellaSolarAdminContext _db;
    private readonly GoverlaExchangeRateClient _goverla;

    public ProjectCurrencyService(SellaSolarAdminContext db, GoverlaExchangeRateClient goverla)
    {
        _db = db;
        _goverla = goverla;
    }

    public async Task SetCurrencyAsync(int projectId, string? currency, CancellationToken ct = default)
    {
        var project = await _db.Projects
            .Include(p => p.ProjectExchangeRates)
            .FirstOrDefaultAsync(p => p.Id == projectId, ct)
            ?? throw new NotFoundException($"Project {projectId} was not found.");

        string? normalized = null;
        if (!string.IsNullOrWhiteSpace(currency))
        {
            if (!Currencies.IsSupported(currency))
                throw new ValidationException("Валюта проєкту: UAH, USD або EUR.");
            normalized = Currencies.Normalize(currency);
        }

        EnsureRatesMutable(project);

        var previous = project.Currency;
        project.Currency = normalized;
        project.UpdatedAt = DateTime.UtcNow;

        if (!string.Equals(previous, normalized, StringComparison.OrdinalIgnoreCase))
        {
            project.UseManualExchangeRates = false;
            if (project.ProjectExchangeRates.Count > 0)
                _db.ProjectExchangeRates.RemoveRange(project.ProjectExchangeRates);
        }

        await _db.SaveChangesAsync(ct);

        if (normalized is not null)
            await EnsureExchangeRatesAsync(projectId, forceRefresh: false, ct);
    }

    /// <summary>
    /// Fetches missing (or all, when <paramref name="forceRefresh"/>) buy rates from Goverla
    /// and freezes them on the project. Existing rates are kept when not forcing refresh.
    /// Manual mode skips Goverla entirely.
    /// </summary>
    public async Task EnsureExchangeRatesAsync(
        int projectId,
        bool forceRefresh,
        CancellationToken ct = default)
    {
        var project = await _db.Projects
            .Include(p => p.ProjectExchangeRates)
            .Include(p => p.ProjectItems).ThenInclude(i => i.WarehouseItem)
            .Include(p => p.ProjectExpenses)
            .Include(p => p.ProjectPayments)
            .FirstOrDefaultAsync(p => p.Id == projectId, ct)
            ?? throw new NotFoundException($"Project {projectId} was not found.");

        if (string.IsNullOrWhiteSpace(project.Currency))
            throw new ValidationException("Спочатку оберіть валюту проєкту для акту.");

        if (forceRefresh)
            EnsureRatesMutable(project);

        if (project.UseManualExchangeRates)
        {
            if (forceRefresh)
                throw new ValidationException("Спочатку вимкніть свій курс, щоб оновити курси з Говерли.");
            return;
        }

        await ApplyGoverlaRatesAsync(project, forceRefresh, onlyMissing: !forceRefresh, ct);
    }

    public async Task SetManualExchangeRatesAsync(
        int projectId,
        SetManualExchangeRatesRequest request,
        CancellationToken ct = default)
    {
        var project = await _db.Projects
            .Include(p => p.ProjectExchangeRates)
            .Include(p => p.ProjectItems).ThenInclude(i => i.WarehouseItem)
            .Include(p => p.ProjectExpenses)
            .Include(p => p.ProjectPayments)
            .FirstOrDefaultAsync(p => p.Id == projectId, ct)
            ?? throw new NotFoundException($"Project {projectId} was not found.");

        if (string.IsNullOrWhiteSpace(project.Currency))
            throw new ValidationException("Спочатку оберіть валюту проєкту для акту.");

        EnsureRatesMutable(project);

        if (request.UseManualExchangeRates)
        {
            EnableManualMode(project);
            if (request.Rates is { Count: > 0 })
                ApplyManualRates(project, request.Rates);
            project.UpdatedAt = DateTime.UtcNow;
            await _db.SaveChangesAsync(ct);
            return;
        }

        await DisableManualModeAsync(project, ct);
    }

    private static void EnsureRatesMutable(Project project)
    {
        if (project.Status == ProjectStatuses.Completed)
            throw new ValidationException(
                "На завершеному проєкті не можна змінювати курси або отримувати актуальні. Спочатку поверніть проєкт у роботу.");
    }

    public static IReadOnlyList<string> CollectNeededFromCurrencies(Project project, string projectCurrency)
    {
        var needed = new HashSet<string>(StringComparer.OrdinalIgnoreCase);
        foreach (var item in project.ProjectItems)
        {
            var code = item.WarehouseItem?.Currency;
            if (string.IsNullOrWhiteSpace(code) || !Currencies.IsSupported(code))
                continue;
            var from = Currencies.Normalize(code);
            if (!string.Equals(from, projectCurrency, StringComparison.OrdinalIgnoreCase))
                needed.Add(from);
        }

        foreach (var expense in project.ProjectExpenses)
        {
            var code = expense.Currency;
            if (string.IsNullOrWhiteSpace(code) || !Currencies.IsSupported(code))
                continue;
            var from = Currencies.Normalize(code);
            if (!string.Equals(from, projectCurrency, StringComparison.OrdinalIgnoreCase))
                needed.Add(from);
        }

        foreach (var payment in project.ProjectPayments)
        {
            var code = payment.Currency;
            if (string.IsNullOrWhiteSpace(code) || !Currencies.IsSupported(code))
                continue;
            var from = Currencies.Normalize(code);
            if (!string.Equals(from, projectCurrency, StringComparison.OrdinalIgnoreCase))
                needed.Add(from);
        }

        return needed.OrderBy(c => c).ToList();
    }

    public static decimal ConvertToProjectCurrency(
        decimal amount,
        string fromCurrency,
        string projectCurrency,
        IReadOnlyDictionary<string, decimal> ratesFromToProject)
    {
        var from = Currencies.Normalize(fromCurrency);
        var to = Currencies.Normalize(projectCurrency);
        if (from == to)
            return amount;

        if (!ratesFromToProject.TryGetValue(from, out var rate))
            throw new ValidationException($"Немає збереженого курсу 1 {from} = … {to}.");

        return Math.Round(amount * rate, 2, MidpointRounding.AwayFromZero);
    }

    private static void EnableManualMode(Project project)
    {
        foreach (var row in project.ProjectExchangeRates)
        {
            SnapshotGoverlaIfNeeded(row);
            RestoreManualRateIfSaved(row);
        }

        project.UseManualExchangeRates = true;
    }

    private async Task DisableManualModeAsync(Project project, CancellationToken ct)
    {
        var projectCurrency = Currencies.Normalize(project.Currency!);
        var needed = CollectNeededFromCurrencies(project, projectCurrency);
        var existing = project.ProjectExchangeRates
            .ToDictionary(r => Currencies.Normalize(r.FromCurrency), StringComparer.OrdinalIgnoreCase);

        var missingSnapshot = needed
            .Where(c => !existing.TryGetValue(c, out var row) || row.GoverlaRate is null or <= 0)
            .ToList();

        GoverlaUahQuotes? quotes = null;
        if (missingSnapshot.Count > 0)
            quotes = await _goverla.GetBuyQuotesVsUahAsync(ct);

        var now = DateTime.UtcNow;
        var restoredCurrencies = new HashSet<string>(StringComparer.OrdinalIgnoreCase);

        foreach (var row in project.ProjectExchangeRates)
            RememberManualRate(row);

        foreach (var row in project.ProjectExchangeRates.ToList())
        {
            var from = Currencies.Normalize(row.FromCurrency);
            if (row.GoverlaRate is > 0 && row.GoverlaRateDate is not null)
            {
                row.Rate = row.GoverlaRate.Value;
                row.RateDate = row.GoverlaRateDate.Value;
                row.FetchedAt = row.GoverlaFetchedAt ?? now;
                row.Source = SourceGoverla;
                restoredCurrencies.Add(from);
                continue;
            }

            if (quotes is not null && needed.Contains(from, StringComparer.OrdinalIgnoreCase))
            {
                ApplyGoverlaQuote(row, from, projectCurrency, quotes, now);
                restoredCurrencies.Add(from);
                continue;
            }

            _db.ProjectExchangeRates.Remove(row);
        }

        if (quotes is not null)
        {
            foreach (var from in needed.Where(c => !restoredCurrencies.Contains(c)))
            {
                var row = new ProjectExchangeRate
                {
                    ProjectId = project.Id,
                    FromCurrency = from
                };
                ApplyGoverlaQuote(row, from, projectCurrency, quotes, now);
                _db.ProjectExchangeRates.Add(row);
            }
        }

        project.UseManualExchangeRates = false;
        project.UpdatedAt = now;
        await _db.SaveChangesAsync(ct);
    }

    private void ApplyManualRates(Project project, IReadOnlyList<ManualExchangeRateInput> rates)
    {
        var projectCurrency = Currencies.Normalize(project.Currency!);
        var needed = CollectNeededFromCurrencies(project, projectCurrency)
            .ToHashSet(StringComparer.OrdinalIgnoreCase);
        var existing = project.ProjectExchangeRates
            .ToDictionary(r => Currencies.Normalize(r.FromCurrency), StringComparer.OrdinalIgnoreCase);
        var now = DateTime.UtcNow;
        var seen = new HashSet<string>(StringComparer.OrdinalIgnoreCase);

        foreach (var input in rates)
        {
            if (string.IsNullOrWhiteSpace(input.FromCurrency) || !Currencies.IsSupported(input.FromCurrency))
                throw new ValidationException("Валюта курсу: UAH, USD або EUR.");

            var from = Currencies.Normalize(input.FromCurrency);
            if (string.Equals(from, projectCurrency, StringComparison.OrdinalIgnoreCase))
                throw new ValidationException("Курс для валюти акту не потрібен.");
            if (!needed.Contains(from) && !existing.ContainsKey(from))
                throw new ValidationException($"Курс 1 {from} = … {projectCurrency} зараз не потрібен.");
            if (input.Rate <= 0)
                throw new ValidationException($"Курс 1 {from} має бути більшим за нуль.");
            if (!seen.Add(from))
                throw new ValidationException($"Курс 1 {from} вказано двічі.");

            if (existing.TryGetValue(from, out var row))
            {
                SnapshotGoverlaIfNeeded(row);
                row.Rate = input.Rate;
                row.RateDate = now;
                row.FetchedAt = now;
                row.Source = SourceManual;
                RememberManualRate(row);
            }
            else
            {
                var created = new ProjectExchangeRate
                {
                    ProjectId = project.Id,
                    FromCurrency = from,
                    Rate = input.Rate,
                    RateDate = now,
                    FetchedAt = now,
                    Source = SourceManual
                };
                RememberManualRate(created);
                _db.ProjectExchangeRates.Add(created);
            }
        }
    }

    private async Task ApplyGoverlaRatesAsync(
        Project project,
        bool forceRefresh,
        bool onlyMissing,
        CancellationToken ct)
    {
        var projectCurrency = Currencies.Normalize(project.Currency!);
        var needed = CollectNeededFromCurrencies(project, projectCurrency);
        if (needed.Count == 0)
            return;

        var existing = project.ProjectExchangeRates
            .ToDictionary(r => Currencies.Normalize(r.FromCurrency), StringComparer.OrdinalIgnoreCase);

        var missing = needed
            .Where(c => forceRefresh || !onlyMissing || !existing.ContainsKey(c))
            .ToList();

        if (missing.Count == 0)
            return;

        var quotes = await _goverla.GetBuyQuotesVsUahAsync(ct);
        var now = DateTime.UtcNow;

        foreach (var from in missing)
        {
            if (existing.TryGetValue(from, out var row))
            {
                ApplyGoverlaQuote(row, from, projectCurrency, quotes, now);
            }
            else
            {
                var created = new ProjectExchangeRate
                {
                    ProjectId = project.Id,
                    FromCurrency = from
                };
                ApplyGoverlaQuote(created, from, projectCurrency, quotes, now);
                _db.ProjectExchangeRates.Add(created);
            }
        }

        project.UpdatedAt = now;
        await _db.SaveChangesAsync(ct);
    }

    private static void ApplyGoverlaQuote(
        ProjectExchangeRate row,
        string from,
        string projectCurrency,
        GoverlaUahQuotes quotes,
        DateTime now)
    {
        var rate = Currencies.RateFromUahQuotes(from, projectCurrency, quotes.BidValues);
        var rateDate = quotes.RateDateForPair(from, projectCurrency);
        row.Rate = rate;
        row.RateDate = rateDate;
        row.FetchedAt = now;
        row.Source = SourceGoverla;
        row.GoverlaRate = rate;
        row.GoverlaRateDate = rateDate;
        row.GoverlaFetchedAt = now;
    }

    private static void SnapshotGoverlaIfNeeded(ProjectExchangeRate row)
    {
        if (row.GoverlaRate is > 0)
            return;
        if (!string.Equals(row.Source, SourceGoverla, StringComparison.OrdinalIgnoreCase))
            return;

        row.GoverlaRate = row.Rate;
        row.GoverlaRateDate = row.RateDate;
        row.GoverlaFetchedAt = row.FetchedAt;
    }

    private static void RememberManualRate(ProjectExchangeRate row)
    {
        if (!string.Equals(row.Source, SourceManual, StringComparison.OrdinalIgnoreCase) || row.Rate <= 0)
            return;

        row.ManualRate = row.Rate;
        row.ManualRateDate = row.RateDate;
        row.ManualFetchedAt = row.FetchedAt;
    }

    private static void RestoreManualRateIfSaved(ProjectExchangeRate row)
    {
        if (row.ManualRate is not > 0 || row.ManualRateDate is null)
            return;

        row.Rate = row.ManualRate.Value;
        row.RateDate = row.ManualRateDate.Value;
        row.FetchedAt = row.ManualFetchedAt ?? row.FetchedAt;
        row.Source = SourceManual;
    }
}

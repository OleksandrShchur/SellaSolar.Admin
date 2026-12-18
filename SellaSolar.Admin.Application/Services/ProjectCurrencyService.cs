using Microsoft.EntityFrameworkCore;
using SellaSolar.Admin.Application.Common;
using SellaSolar.Admin.Data.Context;
using SellaSolar.Admin.Data.Entities;
using SellaSolar.Admin.Domain.Constants;

namespace SellaSolar.Admin.Application.Services;

public class ProjectCurrencyService
{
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

        var previous = project.Currency;
        project.Currency = normalized;
        project.UpdatedAt = DateTime.UtcNow;

        if (!string.Equals(previous, normalized, StringComparison.OrdinalIgnoreCase)
            && project.ProjectExchangeRates.Count > 0)
        {
            _db.ProjectExchangeRates.RemoveRange(project.ProjectExchangeRates);
        }

        await _db.SaveChangesAsync(ct);

        if (normalized is not null)
            await EnsureExchangeRatesAsync(projectId, forceRefresh: false, ct);
    }

    /// <summary>
    /// Fetches missing (or all, when <paramref name="forceRefresh"/>) sell rates from Goverla
    /// and freezes them on the project. Existing rates are kept when not forcing refresh.
    /// </summary>
    public async Task EnsureExchangeRatesAsync(
        int projectId,
        bool forceRefresh,
        CancellationToken ct = default)
    {
        var project = await _db.Projects
            .Include(p => p.ProjectExchangeRates)
            .Include(p => p.ProjectItems).ThenInclude(i => i.WarehouseItem)
            .FirstOrDefaultAsync(p => p.Id == projectId, ct)
            ?? throw new NotFoundException($"Project {projectId} was not found.");

        if (string.IsNullOrWhiteSpace(project.Currency))
            throw new ValidationException("Спочатку оберіть валюту проєкту для акту.");

        var projectCurrency = Currencies.Normalize(project.Currency);
        var needed = CollectNeededFromCurrencies(project, projectCurrency);
        if (needed.Count == 0)
            return;

        var existing = project.ProjectExchangeRates
            .ToDictionary(r => Currencies.Normalize(r.FromCurrency), StringComparer.OrdinalIgnoreCase);

        var missing = needed
            .Where(c => forceRefresh || !existing.ContainsKey(c))
            .ToList();

        if (missing.Count == 0)
            return;

        var quotes = await _goverla.GetSellQuotesVsUahAsync(ct);
        var now = DateTime.UtcNow;

        foreach (var from in missing)
        {
            var rate = Currencies.RateFromUahQuotes(from, projectCurrency, quotes.AskValues);
            var rateDate = quotes.RateDateForPair(from, projectCurrency);

            if (existing.TryGetValue(from, out var row))
            {
                row.Rate = rate;
                row.RateDate = rateDate;
                row.FetchedAt = now;
                row.Source = "Goverla";
            }
            else
            {
                _db.ProjectExchangeRates.Add(new ProjectExchangeRate
                {
                    ProjectId = project.Id,
                    FromCurrency = from,
                    Rate = rate,
                    RateDate = rateDate,
                    FetchedAt = now,
                    Source = "Goverla"
                });
            }
        }

        project.UpdatedAt = now;
        await _db.SaveChangesAsync(ct);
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
}

namespace SellaSolar.Admin.Domain.Constants;

public static class Currencies
{
    public const string Usd = "USD";
    public const string Uah = "UAH";
    public const string Eur = "EUR";

    public static readonly IReadOnlySet<string> All = new HashSet<string>(StringComparer.OrdinalIgnoreCase)
    {
        Usd,
        Uah,
        Eur
    };

    public static bool IsSupported(string? currency) =>
        !string.IsNullOrWhiteSpace(currency) && All.Contains(currency.Trim());

    public static string Normalize(string currency) => currency.Trim().ToUpperInvariant();

    public static string Symbol(string? currency) =>
        Normalize(currency ?? Usd) switch
        {
            Uah => "₴",
            Eur => "€",
            _ => "$"
        };

    public static string DisplayNameUk(string? currency) =>
        Normalize(currency ?? Usd) switch
        {
            Uah => "гривнях",
            Eur => "євро",
            _ => "доларах США"
        };

    /// <summary>
    /// Builds rate as 1 <paramref name="fromCurrency"/> = X <paramref name="toCurrency"/>
    /// from Goverla sell quotes vs UAH (ask).
    /// </summary>
    public static decimal RateFromUahQuotes(
        string fromCurrency,
        string toCurrency,
        IReadOnlyDictionary<string, decimal> askVsUah)
    {
        var from = Normalize(fromCurrency);
        var to = Normalize(toCurrency);
        if (from == to)
            return 1m;

        decimal UahPer(string code)
        {
            if (code == Uah)
                return 1m;
            if (!askVsUah.TryGetValue(code, out var rate) || rate <= 0)
                throw new InvalidOperationException($"Немає курсу продажу {code}/UAH з Говерли.");
            return rate;
        }

        // amount_to = amount_from * (uahPerFrom / uahPerTo)
        return UahPer(from) / UahPer(to);
    }
}

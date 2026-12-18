using System.Globalization;
using System.Text;
using System.Text.Json;
using SellaSolar.Admin.Application.Common;
using SellaSolar.Admin.Domain.Constants;

namespace SellaSolar.Admin.Application.Services;

/// <summary>
/// Reads cash sell (ask) rates from Goverla GraphQL API (https://goverla.ua / api.goverla.ua).
/// Quotes are vs UAH.
/// </summary>
public class GoverlaExchangeRateClient
{
    private const string GraphQlUrl = "https://api.goverla.ua/graphql";
    private const string Query = """
        query Point($alias: Alias!) {
          point(alias: $alias) {
            rates {
              currency { codeAlpha exponent }
              ask { absolute updatedAt }
            }
          }
        }
        """;

    private readonly HttpClient _http;

    public GoverlaExchangeRateClient(HttpClient http)
    {
        _http = http;
        if (_http.DefaultRequestHeaders.UserAgent.Count == 0)
            _http.DefaultRequestHeaders.TryAddWithoutValidation(
                "User-Agent",
                "SellaSolar.Admin/1.0");
    }

    public async Task<GoverlaUahQuotes> GetSellQuotesVsUahAsync(CancellationToken ct = default)
    {
        var payload = new
        {
            operationName = "Point",
            variables = new { alias = "goverla-ua" },
            query = Query
        };

        using var content = new StringContent(
            JsonSerializer.Serialize(payload),
            Encoding.UTF8,
            "application/json");

        using var response = await _http.PostAsync(GraphQlUrl, content, ct);
        if (!response.IsSuccessStatusCode)
            throw new ValidationException("Не вдалося отримати курси з Говерли. Спробуйте пізніше.");

        await using var stream = await response.Content.ReadAsStreamAsync(ct);
        using var doc = await JsonDocument.ParseAsync(stream, cancellationToken: ct);

        if (!doc.RootElement.TryGetProperty("data", out var data) ||
            data.ValueKind == JsonValueKind.Null ||
            !data.TryGetProperty("point", out var point) ||
            point.ValueKind == JsonValueKind.Null ||
            !point.TryGetProperty("rates", out var rates) ||
            rates.ValueKind != JsonValueKind.Array)
        {
            throw new ValidationException("Говерла повернула неочікувану відповідь.");
        }

        var quotes = new Dictionary<string, GoverlaQuote>(StringComparer.OrdinalIgnoreCase);
        foreach (var rate in rates.EnumerateArray())
        {
            if (!rate.TryGetProperty("currency", out var currency))
                continue;
            if (!currency.TryGetProperty("codeAlpha", out var codeEl))
                continue;

            var code = codeEl.GetString()?.Trim().ToUpperInvariant();
            if (code is not ("USD" or "EUR"))
                continue;

            if (!rate.TryGetProperty("ask", out var ask))
                continue;

            var absolute = ask.GetProperty("absolute").GetInt64();
            var exponent = currency.TryGetProperty("exponent", out var expEl)
                ? expEl.GetInt32()
                : 2;
            if (exponent < 0 || exponent > 8)
                exponent = 2;

            var value = absolute / (decimal)Math.Pow(10, exponent);
            if (value <= 0)
                continue;

            var updatedAt = ask.TryGetProperty("updatedAt", out var updatedEl)
                && updatedEl.ValueKind == JsonValueKind.String
                && DateTime.TryParse(
                    updatedEl.GetString(),
                    CultureInfo.InvariantCulture,
                    DateTimeStyles.RoundtripKind,
                    out var parsed)
                ? parsed.ToUniversalTime()
                : DateTime.UtcNow;

            quotes[code] = new GoverlaQuote(value, updatedAt);
        }

        if (!quotes.ContainsKey(Currencies.Usd) || !quotes.ContainsKey(Currencies.Eur))
            throw new ValidationException("Говерла не повернула курси продажу USD/EUR.");

        return new GoverlaUahQuotes(quotes);
    }
}

public sealed record GoverlaQuote(decimal AskVsUah, DateTime UpdatedAtUtc);

public sealed record GoverlaUahQuotes(IReadOnlyDictionary<string, GoverlaQuote> ByCode)
{
    public IReadOnlyDictionary<string, decimal> AskValues =>
        ByCode.ToDictionary(kv => kv.Key, kv => kv.Value.AskVsUah, StringComparer.OrdinalIgnoreCase);

    public DateTime RateDateForPair(string fromCurrency, string toCurrency)
    {
        var from = Currencies.Normalize(fromCurrency);
        var to = Currencies.Normalize(toCurrency);
        var dates = new List<DateTime>();
        if (from != Currencies.Uah && ByCode.TryGetValue(from, out var f))
            dates.Add(f.UpdatedAtUtc);
        if (to != Currencies.Uah && ByCode.TryGetValue(to, out var t))
            dates.Add(t.UpdatedAtUtc);
        return dates.Count > 0 ? dates.Max() : DateTime.UtcNow;
    }
}

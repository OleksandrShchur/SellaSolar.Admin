using Microsoft.EntityFrameworkCore;
using SellaSolar.Admin.Application.Common;
using SellaSolar.Admin.Application.DTOs;
using SellaSolar.Admin.Data.Context;
using SellaSolar.Admin.Data.Entities;

namespace SellaSolar.Admin.Application.Services;

public class AppSettingsService
{
    private static readonly HashSet<string> SupportedCurrencies = new(StringComparer.OrdinalIgnoreCase)
    {
        "USD", "UAH", "EUR"
    };

    private readonly SellaSolarAdminContext _db;

    public AppSettingsService(SellaSolarAdminContext db)
    {
        _db = db;
    }

    public async Task<AppSettingsDto> GetSettingsAsync(CancellationToken ct = default)
    {
        var settings = await _db.AppSettings.AsNoTracking().FirstOrDefaultAsync(s => s.Id == 1, ct);
        if (settings is null)
        {
            settings = await EnsureDefaultSettingsAsync(ct);
        }

        return ToDto(settings);
    }

    public async Task<AppSettingsDto> UpdateSettingsAsync(UpdateAppSettingsRequest request, CancellationToken ct = default)
    {
        ValidateRequest(request);

        var entity = await _db.AppSettings.FirstOrDefaultAsync(s => s.Id == 1, ct);
        if (entity is null)
        {
            entity = new AppSetting { Id = 1 };
            _db.AppSettings.Add(entity);
        }

        entity.CompanyName = request.CompanyName.Trim();
        entity.SellerName = request.SellerName.Trim();
        entity.BankName = request.BankName.Trim();
        entity.Iban = request.Iban.Trim();
        entity.Edrpou = request.Edrpou.Trim();
        entity.Mfo = request.Mfo.Trim();
        entity.Phone = request.Phone.Trim();
        entity.Address = request.Address.Trim();
        entity.Email = request.Email.Trim();
        entity.Currency = request.Currency.Trim().ToUpperInvariant();
        entity.UpdatedAt = DateTime.UtcNow;

        await _db.SaveChangesAsync(ct);
        return ToDto(entity);
    }

    public async Task<string?> UpdateLogoAsync(string relativeUrl, CancellationToken ct = default)
    {
        if (string.IsNullOrWhiteSpace(relativeUrl))
            throw new ValidationException("Шлях до логотипу обов'язковий.");

        var entity = await _db.AppSettings.FirstOrDefaultAsync(s => s.Id == 1, ct);
        if (entity is null)
        {
            entity = new AppSetting { Id = 1 };
            _db.AppSettings.Add(entity);
        }

        var oldLogoUrl = entity.LogoUrl;
        entity.LogoUrl = relativeUrl.Trim();
        entity.UpdatedAt = DateTime.UtcNow;

        await _db.SaveChangesAsync(ct);
        return oldLogoUrl;
    }

    public async Task<string?> DeleteLogoAsync(CancellationToken ct = default)
    {
        var entity = await _db.AppSettings.FirstOrDefaultAsync(s => s.Id == 1, ct);
        if (entity is null)
        {
            return null;
        }

        var oldLogoUrl = entity.LogoUrl;
        entity.LogoUrl = null;
        entity.UpdatedAt = DateTime.UtcNow;

        await _db.SaveChangesAsync(ct);
        return oldLogoUrl;
    }

    private async Task<AppSetting> EnsureDefaultSettingsAsync(CancellationToken ct)
    {
        var existing = await _db.AppSettings.FirstOrDefaultAsync(s => s.Id == 1, ct);
        if (existing is not null) return existing;

        var defaultEntity = new AppSetting
        {
            Id = 1,
            CompanyName = "SELLA SOLAR",
            SellerName = "ФОП Карлічук Я.В.",
            BankName = "АТ «УНІВЕРСАЛ БАНК»",
            Iban = "UA233220010000026000350064724",
            Edrpou = "3695303673",
            Mfo = "322001",
            Phone = "068 66 96 774",
            Address = "селище Товсте, вул.С.Наливайка 67",
            Email = "sella.solarix@gmail.com",
            LogoUrl = null,
            Currency = "USD",
            UpdatedAt = DateTime.UtcNow
        };

        _db.AppSettings.Add(defaultEntity);
        await _db.SaveChangesAsync(ct);
        return defaultEntity;
    }

    private static void ValidateRequest(UpdateAppSettingsRequest request)
    {
        if (string.IsNullOrWhiteSpace(request.CompanyName))
            throw new ValidationException("Назва компанії обов'язкова.");
        if (request.CompanyName.Length > 200)
            throw new ValidationException("Назва компанії не може перевищувати 200 символів.");

        if (string.IsNullOrWhiteSpace(request.SellerName))
            throw new ValidationException("Найменування продавця/виконавця обов'язкове.");
        if (request.SellerName.Length > 200)
            throw new ValidationException("Найменування продавця/виконавця не може перевищувати 200 символів.");

        if (string.IsNullOrWhiteSpace(request.BankName))
            throw new ValidationException("Назва банку обов'язкова.");
        if (request.BankName.Length > 200)
            throw new ValidationException("Назва банку не може перевищувати 200 символів.");

        if (string.IsNullOrWhiteSpace(request.Iban))
            throw new ValidationException("IBAN обов'язковий.");
        if (request.Iban.Length > 50)
            throw new ValidationException("IBAN не може перевищувати 50 символів.");

        if (string.IsNullOrWhiteSpace(request.Edrpou))
            throw new ValidationException("ЄДРПОУ/ІПН обов'язковий.");
        if (request.Edrpou.Length > 20)
            throw new ValidationException("ЄДРПОУ/ІПН не може перевищувати 20 символів.");

        if (string.IsNullOrWhiteSpace(request.Mfo))
            throw new ValidationException("МФО обов'язкове.");
        if (request.Mfo.Length > 20)
            throw new ValidationException("МФО не може перевищувати 20 символів.");

        if (string.IsNullOrWhiteSpace(request.Phone))
            throw new ValidationException("Телефон обов'язковий.");
        if (request.Phone.Length > 50)
            throw new ValidationException("Телефон не може перевищувати 50 символів.");

        if (string.IsNullOrWhiteSpace(request.Address))
            throw new ValidationException("Адреса обов'язкова.");
        if (request.Address.Length > 500)
            throw new ValidationException("Адреса не може перевищувати 500 символів.");

        if (string.IsNullOrWhiteSpace(request.Email))
            throw new ValidationException("Email обов'язковий.");
        if (request.Email.Length > 200)
            throw new ValidationException("Email не може перевищувати 200 символів.");

        if (string.IsNullOrWhiteSpace(request.Currency) || !SupportedCurrencies.Contains(request.Currency.Trim()))
            throw new ValidationException("Непідтримувана валюта. Дозволені: USD, UAH, EUR.");
    }

    private static AppSettingsDto ToDto(AppSetting setting) =>
        new(
            setting.CompanyName,
            setting.SellerName,
            setting.BankName,
            setting.Iban,
            setting.Edrpou,
            setting.Mfo,
            setting.Phone,
            setting.Address,
            setting.Email,
            setting.LogoUrl,
            setting.Currency,
            setting.UpdatedAt
        );
}

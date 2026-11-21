using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using SellaSolar.Admin.Application.Common;
using SellaSolar.Admin.Application.DTOs;
using SellaSolar.Admin.Application.Services;
using SellaSolar.Admin.Domain.Authorization;

namespace SellaSolar.Admin.Server.Controllers;

[ApiController]
[Route("api/settings")]
public class SettingsController : ControllerBase
{
    private static readonly HashSet<string> AllowedImageExtensions = new(StringComparer.OrdinalIgnoreCase)
    {
        ".jpg", ".jpeg", ".png", ".svg", ".webp"
    };

    private readonly AppSettingsService _settings;
    private readonly ProjectReportService _reportService;
    private readonly IWebHostEnvironment _env;

    public SettingsController(
        AppSettingsService settings,
        ProjectReportService reportService,
        IWebHostEnvironment env)
    {
        _settings = settings;
        _reportService = reportService;
        _env = env;
    }

    [HttpGet("sample-report")]
    [Authorize(Roles = AppRoles.Admin)]
    public async Task<IActionResult> GetSampleReport(CancellationToken ct)
    {
        var (pdf, fileName) = await _reportService.GenerateSampleAsync(null, ct);
        return File(pdf, "application/pdf", fileName);
    }

    [HttpPost("sample-report")]
    [Authorize(Roles = AppRoles.Admin)]
    public async Task<IActionResult> PostSampleReport([FromBody] UpdateAppSettingsRequest? request, CancellationToken ct)
    {
        var (pdf, fileName) = await _reportService.GenerateSampleAsync(request, ct);
        return File(pdf, "application/pdf", fileName);
    }

    [HttpGet]
    [AllowAnonymous]
    public async Task<ActionResult<AppSettingsDto>> GetSettings(CancellationToken ct)
    {
        var settings = await _settings.GetSettingsAsync(ct);
        return Ok(settings);
    }

    [HttpPut]
    [Authorize(Roles = AppRoles.Admin)]
    public async Task<ActionResult<AppSettingsDto>> UpdateSettings([FromBody] UpdateAppSettingsRequest request, CancellationToken ct)
    {
        try
        {
            var updated = await _settings.UpdateSettingsAsync(request, ct);
            return Ok(updated);
        }
        catch (ValidationException ex)
        {
            return BadRequest(new { message = ex.Message });
        }
    }

    [HttpPost("logo")]
    [Authorize(Roles = AppRoles.Admin)]
    [RequestSizeLimit(10_000_000)]
    public async Task<ActionResult<AppSettingsDto>> UploadLogo(IFormFile file, CancellationToken ct)
    {
        if (file is null || file.Length == 0)
            return BadRequest(new { message = "Файл логотипу обов'язковий." });

        var ext = Path.GetExtension(file.FileName);
        if (string.IsNullOrWhiteSpace(ext) || !AllowedImageExtensions.Contains(ext))
            return BadRequest(new { message = "Дозволені лише файли зображень (.png, .jpg, .jpeg, .svg, .webp)." });

        var uploadsRoot = Path.Combine(_env.WebRootPath ?? Path.Combine(_env.ContentRootPath, "wwwroot"), "uploads", "settings");
        Directory.CreateDirectory(uploadsRoot);

        var fileName = $"{Guid.NewGuid():N}{ext.ToLowerInvariant()}";
        var physicalPath = Path.Combine(uploadsRoot, fileName);

        await using (var stream = System.IO.File.Create(physicalPath))
        {
            await file.CopyToAsync(stream, ct);
        }

        var relativeUrl = $"/uploads/settings/{fileName}";

        try
        {
            var oldLogoUrl = await _settings.UpdateLogoAsync(relativeUrl, ct);
            TryDeletePhysicalFile(oldLogoUrl);

            var updated = await _settings.GetSettingsAsync(ct);
            return Ok(updated);
        }
        catch (Exception ex)
        {
            if (System.IO.File.Exists(physicalPath))
                System.IO.File.Delete(physicalPath);

            return BadRequest(new { message = ex.Message });
        }
    }

    [HttpDelete("logo")]
    [Authorize(Roles = AppRoles.Admin)]
    public async Task<ActionResult<AppSettingsDto>> DeleteLogo(CancellationToken ct)
    {
        var oldLogoUrl = await _settings.DeleteLogoAsync(ct);
        TryDeletePhysicalFile(oldLogoUrl);

        var updated = await _settings.GetSettingsAsync(ct);
        return Ok(updated);
    }

    private void TryDeletePhysicalFile(string? relativeUrl)
    {
        if (string.IsNullOrWhiteSpace(relativeUrl)) return;

        // Only delete files within uploads/settings/
        var cleanPath = relativeUrl.TrimStart('/').Replace('\\', '/');
        if (!cleanPath.StartsWith("uploads/settings/", StringComparison.OrdinalIgnoreCase))
            return;

        try
        {
            var physicalPath = Path.Combine(
                _env.WebRootPath ?? Path.Combine(_env.ContentRootPath, "wwwroot"),
                cleanPath.Replace('/', Path.DirectorySeparatorChar));

            if (System.IO.File.Exists(physicalPath))
                System.IO.File.Delete(physicalPath);
        }
        catch
        {
            // Ignore file deletion errors to avoid blocking settings operations
        }
    }
}

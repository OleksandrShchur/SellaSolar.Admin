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
    private readonly AppSettingsService _settings;
    private readonly ProjectReportService _reportService;

    public SettingsController(
        AppSettingsService settings,
        ProjectReportService reportService)
    {
        _settings = settings;
        _reportService = reportService;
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
}

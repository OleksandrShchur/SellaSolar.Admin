using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using SellaSolar.Admin.Application.Common;
using SellaSolar.Admin.Domain.Authorization;
using SellaSolar.Admin.Application.DTOs;
using SellaSolar.Admin.Application.Services;
using SellaSolar.Admin.Server.Services;
using SixLabors.ImageSharp;

namespace SellaSolar.Admin.Server.Controllers;

[ApiController]
[Route("api/projects")]
[Authorize(Policy = AppPolicies.CanManageProjects)]
public class ProjectsController : ControllerBase
{
    private readonly ProjectService _projects;
    private readonly ProjectReportService _reports;
    private readonly ProjectCurrencyService _projectCurrency;
    private readonly IWebHostEnvironment _env;
    private readonly ImgBbImageStorage _imageStorage;

    public ProjectsController(
        ProjectService projects,
        ProjectReportService reports,
        ProjectCurrencyService projectCurrency,
        IWebHostEnvironment env,
        ImgBbImageStorage imageStorage)
    {
        _projects = projects;
        _reports = reports;
        _projectCurrency = projectCurrency;
        _env = env;
        _imageStorage = imageStorage;
    }

    [HttpGet]
    public async Task<ActionResult<IReadOnlyList<ProjectListItemDto>>> GetAll(
        [FromQuery] string? status,
        [FromQuery] string? search,
        CancellationToken ct)
    {
        try
        {
            return Ok(await _projects.GetAllAsync(status, search, ct));
        }
        catch (ValidationException ex)
        {
            return BadRequest(new { message = ex.Message });
        }
    }

    [HttpGet("{id:int}")]
    public async Task<ActionResult<ProjectDetailDto>> GetById(int id, CancellationToken ct)
    {
        var project = await _projects.GetByIdAsync(id, ct);
        return project is null ? NotFound() : Ok(project);
    }

    [HttpPost]
    public async Task<ActionResult<ProjectDetailDto>> Create([FromBody] CreateProjectRequest request, CancellationToken ct)
    {
        try
        {
            var created = await _projects.CreateAsync(request, ct);
            return CreatedAtAction(nameof(GetById), new { id = created.Id }, created);
        }
        catch (ValidationException ex)
        {
            return BadRequest(new { message = ex.Message });
        }
    }

    [HttpPut("{id:int}")]
    public async Task<ActionResult<ProjectDetailDto>> Update(int id, [FromBody] UpdateProjectRequest request, CancellationToken ct)
    {
        try
        {
            return Ok(await _projects.UpdateAsync(id, request, ct));
        }
        catch (NotFoundException)
        {
            return NotFound();
        }
        catch (ValidationException ex)
        {
            return BadRequest(new { message = ex.Message });
        }
        catch (ConflictException ex)
        {
            return Conflict(new { message = ex.Message });
        }
    }

    [HttpPatch("{id:int}/status")]
    public async Task<ActionResult<ProjectDetailDto>> UpdateStatus(
        int id,
        [FromBody] UpdateProjectStatusRequest request,
        CancellationToken ct)
    {
        try
        {
            return Ok(await _projects.UpdateStatusAsync(id, request.Status, ct));
        }
        catch (NotFoundException)
        {
            return NotFound();
        }
        catch (ValidationException ex)
        {
            return BadRequest(new { message = ex.Message });
        }
        catch (ConflictException ex)
        {
            return Conflict(new { message = ex.Message });
        }
    }

    [HttpDelete("{id:int}")]
    public async Task<IActionResult> Delete(int id, CancellationToken ct)
    {
        try
        {
            await _projects.DeleteAsync(id, ct);

            var uploadsRoot = Path.Combine(
                _env.WebRootPath ?? Path.Combine(_env.ContentRootPath, "wwwroot"),
                "uploads",
                "projects",
                id.ToString());
            if (Directory.Exists(uploadsRoot))
                Directory.Delete(uploadsRoot, recursive: true);

            return NoContent();
        }
        catch (NotFoundException)
        {
            return NotFound();
        }
        catch (ConflictException ex)
        {
            return Conflict(new { message = ex.Message });
        }
    }

    [HttpPut("{id:int}/currency")]
    public async Task<ActionResult<ProjectDetailDto>> UpdateCurrency(
        int id,
        [FromBody] UpdateProjectCurrencyRequest request,
        CancellationToken ct)
    {
        try
        {
            await _projectCurrency.SetCurrencyAsync(id, request.Currency, ct);
            var detail = await _projects.GetByIdAsync(id, ct);
            return detail is null ? NotFound() : Ok(detail);
        }
        catch (NotFoundException)
        {
            return NotFound();
        }
        catch (ValidationException ex)
        {
            return BadRequest(new { message = ex.Message });
        }
    }

    [HttpPut("{id:int}/exchange-rates/manual")]
    public async Task<ActionResult<ProjectDetailDto>> SetManualExchangeRates(
        int id,
        [FromBody] SetManualExchangeRatesRequest request,
        CancellationToken ct)
    {
        try
        {
            await _projectCurrency.SetManualExchangeRatesAsync(id, request, ct);
            var detail = await _projects.GetByIdAsync(id, ct);
            return detail is null ? NotFound() : Ok(detail);
        }
        catch (NotFoundException)
        {
            return NotFound();
        }
        catch (ValidationException ex)
        {
            return BadRequest(new { message = ex.Message });
        }
    }

    [HttpPost("{id:int}/exchange-rates/refresh")]
    public async Task<ActionResult<ProjectDetailDto>> RefreshExchangeRates(
        int id,
        [FromBody] RefreshProjectExchangeRatesRequest? request,
        CancellationToken ct)
    {
        try
        {
            await _projectCurrency.EnsureExchangeRatesAsync(
                id,
                forceRefresh: request?.ForceRefresh ?? true,
                ct);
            var detail = await _projects.GetByIdAsync(id, ct);
            return detail is null ? NotFound() : Ok(detail);
        }
        catch (NotFoundException)
        {
            return NotFound();
        }
        catch (ValidationException ex)
        {
            return BadRequest(new { message = ex.Message });
        }
    }

    [HttpGet("{id:int}/report/readiness")]
    public async Task<ActionResult<ProjectReportReadinessDto>> GetReportReadiness(int id, CancellationToken ct)
    {
        try
        {
            return Ok(await _reports.GetReadinessAsync(id, ct));
        }
        catch (NotFoundException)
        {
            return NotFound();
        }
    }

    [HttpGet("{id:int}/report")]
    public async Task<IActionResult> GenerateReport(int id, CancellationToken ct)
    {
        try
        {
            var (pdf, fileName) = await _reports.GenerateAsync(id, ct);
            return File(pdf, "application/pdf", fileName);
        }
        catch (NotFoundException)
        {
            return NotFound();
        }
        catch (ConflictException ex)
        {
            return Conflict(new { message = ex.Message });
        }
        catch (ValidationException ex)
        {
            return BadRequest(new { message = ex.Message });
        }
    }

    [HttpPost("{id:int}/items")]
    public async Task<ActionResult<ProjectItemDto>> AddItem(
        int id,
        [FromBody] AssignProjectItemRequest request,
        CancellationToken ct)
    {
        try
        {
            return Ok(await _projects.AddItemAsync(id, request, ct));
        }
        catch (NotFoundException ex)
        {
            return NotFound(new { message = ex.Message });
        }
        catch (ValidationException ex)
        {
            return BadRequest(new { message = ex.Message });
        }
        catch (ConflictException ex)
        {
            return Conflict(new { message = ex.Message });
        }
    }

    [HttpPut("{id:int}/items/{itemId:int}")]
    public async Task<ActionResult<ProjectItemDto>> UpdateItem(
        int id,
        int itemId,
        [FromBody] UpdateProjectItemRequest request,
        CancellationToken ct)
    {
        try
        {
            return Ok(await _projects.UpdateItemAsync(id, itemId, request, ct));
        }
        catch (NotFoundException ex)
        {
            return NotFound(new { message = ex.Message });
        }
        catch (ValidationException ex)
        {
            return BadRequest(new { message = ex.Message });
        }
        catch (ConflictException ex)
        {
            return Conflict(new { message = ex.Message });
        }
    }

    [HttpPut("{id:int}/items/{itemId:int}/allocations")]
    public async Task<ActionResult<ProjectItemDto>> SetItemAllocations(
        int id,
        int itemId,
        [FromBody] SetProjectItemAllocationsRequest request,
        CancellationToken ct)
    {
        try
        {
            return Ok(await _projects.SetItemAllocationsAsync(id, itemId, request, ct));
        }
        catch (NotFoundException ex)
        {
            return NotFound(new { message = ex.Message });
        }
        catch (ValidationException ex)
        {
            return BadRequest(new { message = ex.Message });
        }
        catch (ConflictException ex)
        {
            return Conflict(new { message = ex.Message });
        }
    }

    [HttpPut("{id:int}/items/{itemId:int}/serials")]
    public async Task<ActionResult<ProjectItemDto>> SetItemSerials(
        int id,
        int itemId,
        [FromBody] SetProjectItemSerialsRequest request,
        CancellationToken ct)
    {
        try
        {
            return Ok(await _projects.SetItemSerialsAsync(id, itemId, request, ct));
        }
        catch (NotFoundException ex)
        {
            return NotFound(new { message = ex.Message });
        }
        catch (ValidationException ex)
        {
            return BadRequest(new { message = ex.Message });
        }
        catch (ConflictException ex)
        {
            return Conflict(new { message = ex.Message });
        }
    }

    [HttpDelete("{id:int}/items/{itemId:int}")]
    public async Task<IActionResult> RemoveItem(int id, int itemId, CancellationToken ct)
    {
        try
        {
            await _projects.RemoveItemAsync(id, itemId, ct);
            return NoContent();
        }
        catch (NotFoundException)
        {
            return NotFound();
        }
    }

    [HttpPost("{id:int}/workers")]
    public async Task<ActionResult<ProjectWorkerDto>> AssignWorker(
        int id,
        [FromBody] AssignProjectWorkerRequest request,
        CancellationToken ct)
    {
        try
        {
            return Ok(await _projects.AssignWorkerAsync(id, request, ct));
        }
        catch (NotFoundException ex)
        {
            return NotFound(new { message = ex.Message });
        }
        catch (ValidationException ex)
        {
            return BadRequest(new { message = ex.Message });
        }
        catch (ConflictException ex)
        {
            return Conflict(new { message = ex.Message });
        }
    }

    [HttpDelete("{id:int}/workers/{assignmentId:int}")]
    public async Task<IActionResult> RemoveWorker(int id, int assignmentId, CancellationToken ct)
    {
        try
        {
            await _projects.RemoveWorkerAsync(id, assignmentId, ct);
            return NoContent();
        }
        catch (NotFoundException)
        {
            return NotFound();
        }
        catch (ValidationException ex)
        {
            return BadRequest(new { message = ex.Message });
        }
    }

    [HttpPost("{id:int}/photos")]
    [RequestSizeLimit(20_000_000)]
    public async Task<ActionResult<ProjectPhotoDto>> UploadPhoto(
        int id,
        IFormFile file,
        [FromForm] string? caption,
        CancellationToken ct)
    {
        if (file is null || file.Length == 0)
            return BadRequest(new { message = "File is required." });

        var allowed = new HashSet<string>(StringComparer.OrdinalIgnoreCase)
        {
            ".jpg", ".jpeg", ".png", ".gif", ".webp", ".bmp"
        };
        var ext = Path.GetExtension(file.FileName);
        if (string.IsNullOrWhiteSpace(ext) || !allowed.Contains(ext))
            return BadRequest(new { message = "Only image files are allowed." });

        if (await _projects.GetByIdAsync(id, ct) is null)
            return NotFound();

        string imageUrl;
        try
        {
            await using var stream = file.OpenReadStream();
            imageUrl = await _imageStorage.UploadWebpAsync(stream, file.FileName, ct);
        }
        catch (UnknownImageFormatException)
        {
            return BadRequest(new { message = "The uploaded file is not a supported image." });
        }
        catch (InvalidOperationException)
        {
            return StatusCode(StatusCodes.Status503ServiceUnavailable, new { message = "Image storage is not configured." });
        }
        catch (HttpRequestException)
        {
            return StatusCode(StatusCodes.Status502BadGateway, new { message = "Image upload to ImgBB failed." });
        }

        try
        {
            var photo = await _projects.AddPhotoAsync(id, imageUrl, caption, ct);
            return Ok(photo);
        }
        catch (NotFoundException)
        {
            return NotFound();
        }
    }

    [HttpDelete("{id:int}/photos/{photoId:int}")]
    public async Task<IActionResult> DeletePhoto(int id, int photoId, CancellationToken ct)
    {
        try
        {
            var relativeUrl = await _projects.RemovePhotoAsync(id, photoId, ct);
            if (!Uri.TryCreate(relativeUrl, UriKind.Absolute, out _))
            {
                var physicalPath = Path.Combine(
                    _env.WebRootPath ?? Path.Combine(_env.ContentRootPath, "wwwroot"),
                    relativeUrl.TrimStart('/').Replace('/', Path.DirectorySeparatorChar));
                if (System.IO.File.Exists(physicalPath))
                    System.IO.File.Delete(physicalPath);
            }

            return NoContent();
        }
        catch (NotFoundException)
        {
            return NotFound();
        }
    }

    [HttpPost("{id:int}/expenses")]
    public async Task<ActionResult<ProjectExpenseDto>> AddExpense(
        int id,
        [FromBody] CreateProjectExpenseRequest request,
        CancellationToken ct)
    {
        try
        {
            return Ok(await _projects.AddExpenseAsync(id, request, ct));
        }
        catch (NotFoundException)
        {
            return NotFound();
        }
        catch (ValidationException ex)
        {
            return BadRequest(new { message = ex.Message });
        }
    }

    [HttpPut("{id:int}/expenses/{expenseId:int}")]
    public async Task<ActionResult<ProjectExpenseDto>> UpdateExpense(
        int id,
        int expenseId,
        [FromBody] UpdateProjectExpenseRequest request,
        CancellationToken ct)
    {
        try
        {
            return Ok(await _projects.UpdateExpenseAsync(id, expenseId, request, ct));
        }
        catch (NotFoundException)
        {
            return NotFound();
        }
        catch (ValidationException ex)
        {
            return BadRequest(new { message = ex.Message });
        }
    }

    [HttpDelete("{id:int}/expenses/{expenseId:int}")]
    public async Task<IActionResult> DeleteExpense(int id, int expenseId, CancellationToken ct)
    {
        try
        {
            await _projects.RemoveExpenseAsync(id, expenseId, ct);
            return NoContent();
        }
        catch (NotFoundException)
        {
            return NotFound();
        }
        catch (ValidationException ex)
        {
            return BadRequest(new { message = ex.Message });
        }
    }

    [HttpPost("{id:int}/payments")]
    public async Task<ActionResult<ProjectPaymentDto>> AddPayment(
        int id,
        [FromBody] CreateProjectPaymentRequest request,
        CancellationToken ct)
    {
        try
        {
            return Ok(await _projects.AddPaymentAsync(id, request, ct));
        }
        catch (NotFoundException)
        {
            return NotFound();
        }
        catch (ValidationException ex)
        {
            return BadRequest(new { message = ex.Message });
        }
    }

    [HttpPut("{id:int}/payments/{paymentId:int}")]
    public async Task<ActionResult<ProjectPaymentDto>> UpdatePayment(
        int id,
        int paymentId,
        [FromBody] UpdateProjectPaymentRequest request,
        CancellationToken ct)
    {
        try
        {
            return Ok(await _projects.UpdatePaymentAsync(id, paymentId, request, ct));
        }
        catch (NotFoundException)
        {
            return NotFound();
        }
        catch (ValidationException ex)
        {
            return BadRequest(new { message = ex.Message });
        }
    }

    [HttpDelete("{id:int}/payments/{paymentId:int}")]
    public async Task<IActionResult> DeletePayment(int id, int paymentId, CancellationToken ct)
    {
        try
        {
            await _projects.RemovePaymentAsync(id, paymentId, ct);
            return NoContent();
        }
        catch (NotFoundException)
        {
            return NotFound();
        }
        catch (ValidationException ex)
        {
            return BadRequest(new { message = ex.Message });
        }
    }
}

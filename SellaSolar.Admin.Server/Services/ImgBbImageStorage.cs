using System.Net.Http.Json;
using System.Text.Json.Serialization;
using SixLabors.ImageSharp;
using SixLabors.ImageSharp.Formats.Webp;

namespace SellaSolar.Admin.Server.Services;

public sealed class ImgBbImageStorage(
    IHttpClientFactory httpClientFactory,
    IConfiguration configuration)
{
    public async Task<string> UploadWebpAsync(Stream imageStream, string fileName, CancellationToken ct)
    {
        var apiKey = configuration["ImgBB:ApiKey"];
        if (string.IsNullOrWhiteSpace(apiKey))
            throw new InvalidOperationException("ImgBB API key is not configured.");

        await using var webpStream = new MemoryStream();
        using (var image = await Image.LoadAsync(imageStream, ct))
        {
            await image.SaveAsync(webpStream, new WebpEncoder { Quality = 95 }, ct);
        }

        webpStream.Position = 0;
        using var content = new MultipartFormDataContent();
        using var imageContent = new StreamContent(webpStream);
        imageContent.Headers.ContentType = new System.Net.Http.Headers.MediaTypeHeaderValue("image/webp");
        content.Add(imageContent, "image", Path.ChangeExtension(fileName, ".webp"));

        var client = httpClientFactory.CreateClient(nameof(ImgBbImageStorage));
        using var response = await client.PostAsync(
            $"https://api.imgbb.com/1/upload?key={Uri.EscapeDataString(apiKey)}",
            content,
            ct);

        if (!response.IsSuccessStatusCode)
            throw new HttpRequestException("ImgBB rejected the image upload.", null, response.StatusCode);

        var result = await response.Content.ReadFromJsonAsync<ImgBbUploadResponse>(cancellationToken: ct);
        return result?.Data?.Url
            ?? throw new HttpRequestException("ImgBB returned an invalid upload response.");
    }

    private sealed record ImgBbUploadResponse([property: JsonPropertyName("data")] ImgBbUploadData? Data);
    private sealed record ImgBbUploadData([property: JsonPropertyName("url")] string? Url);
}

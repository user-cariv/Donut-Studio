using System;
using System.Collections.Concurrent;
using System.IO;
using System.Security.Cryptography;
using System.Security.Cryptography.X509Certificates;

namespace DonutBlocker.Services;

/// <summary>
/// Manages a unique per-device local Root CA certificate for optional HTTPS ad/path filtering.
/// The private key stays strictly on this computer in %LocalAppData%\DonutBlocker\ca\ and is never shared.
/// </summary>
public static class RootCaManager
{
    public const string CaCommonName = "Donut Blocker Local Root CA";
    private const string CaFileName = "donut-blocker-ca.pfx";
    private const string CaPassFileName = "donut-blocker-ca.key";

    private static readonly object CaGate = new();
    private static X509Certificate2? _rootCa;
    private static readonly ConcurrentDictionary<string, X509Certificate2> LeafCache = new(StringComparer.OrdinalIgnoreCase);

    private static string CaDir => Path.Combine(AppPaths.Root, "ca");
    private static string CaPath => Path.Combine(CaDir, CaFileName);
    private static string CaPassPath => Path.Combine(CaDir, CaPassFileName);

    public static bool IsInstalledInUserStore()
    {
        try
        {
            using var store = new X509Store(StoreName.Root, StoreLocation.CurrentUser);
            store.Open(OpenFlags.ReadOnly);
            return store.Certificates.Find(X509FindType.FindBySubjectName, CaCommonName, false).Count > 0;
        }
        catch { return false; }
    }

    public static X509Certificate2 EnsureRootCa()
    {
        lock (CaGate)
        {
            if (_rootCa != null && _rootCa.NotAfter > DateTime.UtcNow.AddDays(30))
                return _rootCa;

            Directory.CreateDirectory(CaDir);
            if (File.Exists(CaPath) && File.Exists(CaPassPath))
            {
                try
                {
                    var pass = File.ReadAllText(CaPassPath).Trim();
                    var loaded = new X509Certificate2(
                        File.ReadAllBytes(CaPath),
                        pass,
                        X509KeyStorageFlags.Exportable | X509KeyStorageFlags.UserKeySet);
                    if (loaded.NotAfter > DateTime.UtcNow.AddDays(30))
                    {
                        _rootCa = loaded;
                        return loaded;
                    }
                    loaded.Dispose();
                }
                catch { /* Regenerate below if corrupted */ }
            }

            using var rsa = RSA.Create(2048);
            var req = new CertificateRequest(
                $"CN={CaCommonName}, O=Donut Studio, OU=Local Device Protection",
                rsa,
                HashAlgorithmName.SHA256,
                RSASignaturePadding.Pkcs1);

            req.CertificateExtensions.Add(new X509BasicConstraintsExtension(true, false, 0, true));
            req.CertificateExtensions.Add(new X509KeyUsageExtension(
                X509KeyUsageFlags.KeyCertSign | X509KeyUsageFlags.CrlSign | X509KeyUsageFlags.DigitalSignature, true));
            req.CertificateExtensions.Add(new X509SubjectKeyIdentifierExtension(req.PublicKey, false));

            var serial = new byte[12];
            RandomNumberGenerator.Fill(serial);
            serial[0] &= 0x7F;

            using var created = req.CreateSelfSigned(DateTimeOffset.UtcNow.AddDays(-1), DateTimeOffset.UtcNow.AddYears(5));
            var password = Convert.ToBase64String(RandomNumberGenerator.GetBytes(24));
            var pfxBytes = created.Export(X509ContentType.Pfx, password);
            File.WriteAllBytes(CaPath, pfxBytes);
            File.WriteAllText(CaPassPath, password);

            LeafCache.Clear();
            _rootCa = new X509Certificate2(
                pfxBytes,
                password,
                X509KeyStorageFlags.Exportable | X509KeyStorageFlags.UserKeySet);
            return _rootCa;
        }
    }

    /// <summary>Installs the local Root CA into the current user's Trusted Root store (Windows prompts once).</summary>
    public static bool InstallInUserStore(out string? error)
    {
        error = null;
        try
        {
            var ca = EnsureRootCa();
            if (IsInstalledInUserStore()) return true;

            using var pubOnly = new X509Certificate2(ca.Export(X509ContentType.Cert));
            using var store = new X509Store(StoreName.Root, StoreLocation.CurrentUser);
            store.Open(OpenFlags.ReadWrite);
            store.Add(pubOnly);
            return IsInstalledInUserStore();
        }
        catch (Exception ex)
        {
            error = ex.Message;
            return false;
        }
    }

    /// <summary>Removes all Donut Blocker local Root CA certificates from the current user's Trusted Root store.</summary>
    public static void RemoveFromUserStore()
    {
        try
        {
            using var store = new X509Store(StoreName.Root, StoreLocation.CurrentUser);
            store.Open(OpenFlags.ReadWrite);
            var matches = store.Certificates.Find(X509FindType.FindBySubjectName, CaCommonName, false);
            foreach (var cert in matches)
                store.Remove(cert);
        }
        catch { }

        lock (CaGate)
        {
            foreach (var kv in LeafCache) kv.Value.Dispose();
            LeafCache.Clear();
        }
    }

    /// <summary>Creates (and caches) a short-lived leaf TLS cert for the requested host, signed by our local Root CA.</summary>
    public static X509Certificate2 GetOrCreateLeaf(string host)
    {
        host = host.Trim().ToLowerInvariant();
        if (LeafCache.TryGetValue(host, out var cached) && cached.NotAfter > DateTime.UtcNow.AddDays(2))
            return cached;

        if (LeafCache.Count > 512)
        {
            foreach (var kv in LeafCache)
            {
                if (LeafCache.TryRemove(kv.Key, out var old)) old.Dispose();
            }
        }

        var ca = EnsureRootCa();
        using var rsa = RSA.Create(2048);
        var req = new CertificateRequest($"CN={host}", rsa, HashAlgorithmName.SHA256, RSASignaturePadding.Pkcs1);

        var san = new SubjectAlternativeNameBuilder();
        san.AddDnsName(host);
        req.CertificateExtensions.Add(san.Build());
        req.CertificateExtensions.Add(new X509BasicConstraintsExtension(false, false, 0, true));
        req.CertificateExtensions.Add(new X509KeyUsageExtension(
            X509KeyUsageFlags.DigitalSignature | X509KeyUsageFlags.KeyEncipherment, true));
        req.CertificateExtensions.Add(new X509EnhancedKeyUsageExtension(
            new OidCollection { new Oid("1.3.6.1.5.5.7.3.1") }, false)); // Server Authentication

        var serial = new byte[12];
        RandomNumberGenerator.Fill(serial);
        serial[0] &= 0x7F;

        using var signed = req.Create(ca, DateTimeOffset.UtcNow.AddHours(-1), DateTimeOffset.UtcNow.AddDays(30), serial);
        using var withKey = signed.CopyWithPrivateKey(rsa);
        // Re-import from PFX so Windows Schannel accepts the private key cleanly for SslStream.
        var schannelCert = new X509Certificate2(
            withKey.Export(X509ContentType.Pfx),
            (string?)null,
            X509KeyStorageFlags.Exportable | X509KeyStorageFlags.UserKeySet);

        LeafCache[host] = schannelCert;
        return schannelCert;
    }
}

using System;
using System.Collections.Generic;
using System.Text;

namespace DonutBlocker.Services;

public readonly record struct DnsQuestion(string Name, ushort Type, int EndOffset);

/// <summary>DNS wire format helpers: parse questions, extract CNAME chains for uncloaking, and build blocked answers.</summary>
public static class DnsPacket
{
    public static bool TryParseQuestion(byte[] p, out DnsQuestion question)
    {
        question = default;
        if (p.Length < 17) return false;
        if ((p[2] & 0x80) != 0) return false;            // already a response
        int qdCount = (p[4] << 8) | p[5];
        if (qdCount < 1) return false;

        int pos = 12;
        if (!TryReadName(p, ref pos, out string name)) return false;
        if (pos + 4 > p.Length) return false;

        ushort type = (ushort)((p[pos] << 8) | p[pos + 1]);
        question = new DnsQuestion(name, type, pos + 4);
        return true;
    }

    /// <summary>
    /// Extracts all CNAME targets from a DNS response's Answer section so CNAME-cloaked trackers
    /// (e.g., metrics.site.com -> *.omtrdc.net) are caught and blocked system-wide.
    /// </summary>
    public static List<string> ExtractCnames(byte[] p)
    {
        var list = new List<string>();
        try
        {
            if (p.Length < 12) return list;
            if ((p[2] & 0x80) == 0) return list;         // not a response
            int qdCount = (p[4] << 8) | p[5];
            int anCount = (p[6] << 8) | p[7];
            if (anCount <= 0 || anCount > 64) return list;

            int pos = 12;
            for (int i = 0; i < qdCount; i++)
            {
                if (!TryReadName(p, ref pos, out _)) return list;
                pos += 4;
                if (pos > p.Length) return list;
            }

            for (int i = 0; i < anCount; i++)
            {
                if (!TryReadName(p, ref pos, out _)) return list;
                if (pos + 10 > p.Length) return list;
                ushort type = (ushort)((p[pos] << 8) | p[pos + 1]);
                ushort rdLen = (ushort)((p[pos + 8] << 8) | p[pos + 9]);
                pos += 10;
                if (pos + rdLen > p.Length) return list;

                if (type == 5) // CNAME
                {
                    int namePos = pos;
                    if (TryReadName(p, ref namePos, out string target) && !string.IsNullOrEmpty(target))
                        list.Add(target);
                }
                pos += rdLen;
            }
        }
        catch { }
        return list;
    }

    private static bool TryReadName(byte[] p, ref int pos, out string name)
    {
        name = "";
        var sb = new StringBuilder();
        int cur = pos;
        int endPos = -1;
        int jumps = 0;

        while (true)
        {
            if (cur >= p.Length) return false;
            byte len = p[cur];
            if (len == 0)
            {
                if (endPos < 0) pos = cur + 1;
                break;
            }
            if ((len & 0xC0) == 0xC0) // DNS compression pointer
            {
                if (cur + 1 >= p.Length) return false;
                if (++jumps > 12) return false; // guard against pointer loops
                int ptr = ((len & 0x3F) << 8) | p[cur + 1];
                if (ptr >= p.Length) return false;
                if (endPos < 0) pos = cur + 2;
                endPos = pos;
                cur = ptr;
                continue;
            }
            if ((len & 0xC0) != 0) return false;
            cur++;
            if (cur + len > p.Length) return false;
            if (sb.Length > 0) sb.Append('.');
            sb.Append(Encoding.ASCII.GetString(p, cur, len));
            cur += len;
        }
        name = sb.ToString().ToLowerInvariant();
        return true;
    }

    /// <summary>
    /// Answer for a blocked name: 0.0.0.0 for A, :: for AAAA, and an empty (NOERROR) answer for
    /// every other type so apps give up quickly instead of retrying.
    /// </summary>
    public static byte[] BuildBlocked(byte[] request, DnsQuestion q)
    {
        bool a = q.Type == 1;
        bool aaaa = q.Type == 28;
        int answerLength = a ? 16 : aaaa ? 28 : 0;

        var r = new byte[q.EndOffset + answerLength];
        Array.Copy(request, r, q.EndOffset);              // header + question

        r[2] = (byte)(0x80 | (request[2] & 0x01));        // response, keep "recursion desired"
        r[3] = 0x80;                                      // recursion available, no error
        r[6] = 0;
        r[7] = (byte)((a || aaaa) ? 1 : 0);               // answer count
        r[8] = 0; r[9] = 0;                               // authority
        r[10] = 0; r[11] = 0;                             // additional

        if (a || aaaa)
        {
            int o = q.EndOffset;
            r[o++] = 0xC0; r[o++] = 0x0C;                 // name: pointer to the question
            r[o++] = 0; r[o++] = (byte)q.Type;            // type
            r[o++] = 0; r[o++] = 1;                       // class IN
            r[o++] = 0; r[o++] = 0; r[o++] = 0; r[o++] = 60; // TTL 60 s
            r[o++] = 0; r[o++] = (byte)(a ? 4 : 16);      // data length; the address bytes stay 0
        }
        return r;
    }
}

using System;
using System.Collections.Generic;
using System.Net.Http;
using System.Text.Json;
using System.Threading.Tasks;
using Donut.Analytics;

namespace DonutLauncher.Services;

internal static class DonutFriendsService
{
    public sealed record FriendProfile(string UserId, string Username, string DisplayName, string Platform, bool IsOnline, string CurrentGame, string? FriendshipId = null, int UnreadCount = 0, string? LastMessage = null);
    public sealed record ChatMessage(string Id, string SenderId, string RecipientId, string Body, string CreatedAt);
    public sealed record BundleResult(bool Ok, bool SchemaReady, string Error, List<FriendProfile> Friends, List<FriendProfile> Incoming, List<FriendProfile> Outgoing);

    public static bool IsSchemaMissing(int status, string body)
    {
        if (status == 404) return true;
        return body.Contains("PGRST205", StringComparison.OrdinalIgnoreCase)
            || body.Contains("PGRST202", StringComparison.OrdinalIgnoreCase)
            || body.Contains("42P01", StringComparison.OrdinalIgnoreCase)
            || body.Contains("42883", StringComparison.OrdinalIgnoreCase)
            || body.Contains("Could not find the function", StringComparison.OrdinalIgnoreCase);
    }

    public static string ExtractError(string body, string fallback)
    {
        try
        {
            using var doc = JsonDocument.Parse(body);
            foreach (var key in new[] { "message", "error_description", "error", "details", "hint" })
            {
                if (doc.RootElement.TryGetProperty(key, out var val) && val.ValueKind == JsonValueKind.String)
                {
                    var txt = val.GetString()?.Trim();
                    if (!string.IsNullOrEmpty(txt)) return txt;
                }
            }
        }
        catch { }
        return fallback;
    }

    public static async Task UpsertPresenceAsync(DonutAccountSession account, string currentGame, bool isOnline = true)
    {
        if (!account.IsSignedIn) return;
        var email = account.Email ?? "";
        var at = email.IndexOf('@');
        var username = at > 0 ? email[..at] : account.DisplayName;
        await account.CallSupabaseAsync(HttpMethod.Post, "/rest/v1/rpc/upsert_donut_presence", new
        {
            p_username = username,
            p_display_name = account.DisplayName,
            p_platform = "windows",
            p_current_game = currentGame ?? "",
            p_is_online = isOnline
        });
    }

    public static async Task<BundleResult> LoadBundleAsync(DonutAccountSession account)
    {
        if (!account.IsSignedIn)
        {
            return new(false, true, "Sign in to Donut Studio to add cross-platform Donut Friends.", new(), new(), new());
        }

        var (ok, status, body) = await account.CallSupabaseAsync(HttpMethod.Post, "/rest/v1/rpc/get_donut_friends_bundle", new { });
        if (!ok)
        {
            var missing = IsSchemaMissing(status, body);
            return new(false, !missing, missing ? "Donut Friends backend migration (20261218100000_donut_friends.sql) needs to be applied on Supabase." : ExtractError(body, "Could not load Donut Friends."), new(), new(), new());
        }
        return ParseBundle(body);
    }

    public static BundleResult ParseBundle(string json)
    {
        var friends = new List<FriendProfile>();
        var incoming = new List<FriendProfile>();
        var outgoing = new List<FriendProfile>();
        try
        {
            using var doc = JsonDocument.Parse(json);
            var root = doc.RootElement;
            static List<FriendProfile> ReadList(JsonElement obj, string prop)
            {
                var items = new List<FriendProfile>();
                if (!obj.TryGetProperty(prop, out var arr) || arr.ValueKind != JsonValueKind.Array) return items;
                foreach (var el in arr.EnumerateArray())
                {
                    var uid = el.TryGetProperty("userId", out var u) ? u.GetString() ?? "" : "";
                    if (string.IsNullOrEmpty(uid)) continue;
                    items.Add(new FriendProfile(
                        uid,
                        el.TryGetProperty("username", out var un) ? un.GetString() ?? "" : "",
                        el.TryGetProperty("displayName", out var dn) ? dn.GetString() ?? "" : "",
                        el.TryGetProperty("platform", out var pl) ? pl.GetString() ?? "web" : "web",
                        el.TryGetProperty("isOnline", out var on) && on.ValueKind == JsonValueKind.True,
                        el.TryGetProperty("currentGame", out var cg) ? cg.GetString() ?? "" : "",
                        el.TryGetProperty("friendshipId", out var fi) ? fi.GetString() : null,
                        el.TryGetProperty("unreadCount", out var uc) && uc.TryGetInt32(out var cnt) ? cnt : 0,
                        el.TryGetProperty("lastMessage", out var lm) && lm.ValueKind == JsonValueKind.String ? lm.GetString() : null
                    ));
                }
                return items;
            }
            friends = ReadList(root, "friends");
            incoming = ReadList(root, "incoming");
            outgoing = ReadList(root, "outgoing");
            return new(true, true, "", friends, incoming, outgoing);
        }
        catch (Exception ex)
        {
            return new(false, true, ex.Message, friends, incoming, outgoing);
        }
    }

    public static async Task<(bool Ok, bool SchemaReady, string Error, List<FriendProfile> Results)> SearchUsersAsync(DonutAccountSession account, string query)
    {
        if (!account.IsSignedIn || string.IsNullOrWhiteSpace(query) || query.Trim().Length < 2)
            return (true, true, "", new());
        var (ok, status, body) = await account.CallSupabaseAsync(HttpMethod.Post, "/rest/v1/rpc/find_donut_user", new { p_query = query.Trim() });
        if (!ok)
        {
            var missing = IsSchemaMissing(status, body);
            return (false, !missing, missing ? "Donut Friends database migration pending." : ExtractError(body, "Search failed."), new());
        }
        var results = new List<FriendProfile>();
        try
        {
            using var doc = JsonDocument.Parse(body);
            if (doc.RootElement.ValueKind == JsonValueKind.Array)
            {
                foreach (var el in doc.RootElement.EnumerateArray())
                {
                    var uid = el.TryGetProperty("user_id", out var u) ? u.GetString() ?? "" : "";
                    if (string.IsNullOrEmpty(uid)) continue;
                    results.Add(new FriendProfile(
                        uid,
                        el.TryGetProperty("username", out var un) ? un.GetString() ?? "" : "",
                        el.TryGetProperty("display_name", out var dn) ? dn.GetString() ?? "" : "",
                        el.TryGetProperty("platform", out var pl) ? pl.GetString() ?? "web" : "web",
                        el.TryGetProperty("is_online", out var on) && on.ValueKind == JsonValueKind.True,
                        el.TryGetProperty("current_game", out var cg) ? cg.GetString() ?? "" : ""
                    ));
                }
            }
        }
        catch { }
        return (true, true, "", results);
    }

    public static async Task<(bool Ok, string Message)> SendFriendRequestAsync(DonutAccountSession account, string targetQuery)
    {
        var (ok, status, body) = await account.CallSupabaseAsync(HttpMethod.Post, "/rest/v1/rpc/send_donut_friend_request", new { p_target_query = targetQuery.Trim() });
        if (!ok)
        {
            if (IsSchemaMissing(status, body)) return (false, "Donut Friends database migration pending on Supabase.");
            return (false, ExtractError(body, "Could not add friend."));
        }
        try
        {
            using var doc = JsonDocument.Parse(body);
            var st = doc.RootElement.TryGetProperty("status", out var s) ? s.GetString() : "pending";
            return st switch
            {
                "accepted" => (true, "Friend request accepted! You are now Donut Friends."),
                "already_friends" => (true, "You are already Donut Friends."),
                _ => (true, "Friend request sent across Donut Studio!")
            };
        }
        catch { return (true, "Friend request sent."); }
    }

    public static async Task<(bool Ok, string Message)> RespondRequestAsync(DonutAccountSession account, string friendshipId, bool accept)
    {
        if (!Guid.TryParse(friendshipId, out _)) return (false, "Invalid request ID.");
        var method = accept ? HttpMethod.Patch : HttpMethod.Delete;
        object? payload = accept ? new { status = "accepted", updated_at = DateTime.UtcNow.ToString("O") } : null;
        var (ok, _, body) = await account.CallSupabaseAsync(method, $"/rest/v1/donut_friendships?id=eq.{Uri.EscapeDataString(friendshipId)}", payload);
        return ok ? (true, accept ? "Friend added!" : "Request removed.") : (false, ExtractError(body, "Could not update friend request."));
    }

    public static async Task<(bool Ok, string Error, List<ChatMessage> Messages)> LoadMessagesAsync(DonutAccountSession account, string friendUserId)
    {
        if (!Guid.TryParse(friendUserId, out _)) return (false, "Invalid friend ID.", new());
        var (ok, _, body) = await account.CallSupabaseAsync(HttpMethod.Post, "/rest/v1/rpc/get_donut_friend_messages", new { p_friend_id = friendUserId, p_limit = 80 });
        if (!ok) return (false, ExtractError(body, "Could not load messages."), new());
        return (true, "", ParseMessages(body));
    }

    public static List<ChatMessage> ParseMessages(string json)
    {
        var list = new List<ChatMessage>();
        try
        {
            using var doc = JsonDocument.Parse(json);
            if (doc.RootElement.ValueKind != JsonValueKind.Array) return list;
            foreach (var el in doc.RootElement.EnumerateArray())
            {
                var id = el.TryGetProperty("id", out var i) ? i.GetString() ?? "" : "";
                var sid = el.TryGetProperty("senderId", out var s) ? s.GetString() ?? "" : (el.TryGetProperty("sender_id", out var s2) ? s2.GetString() ?? "" : "");
                var rid = el.TryGetProperty("recipientId", out var r) ? r.GetString() ?? "" : (el.TryGetProperty("recipient_id", out var r2) ? r2.GetString() ?? "" : "");
                var msg = el.TryGetProperty("body", out var b) ? b.GetString() ?? "" : "";
                var ts = el.TryGetProperty("createdAt", out var c) ? c.GetString() ?? "" : (el.TryGetProperty("created_at", out var c2) ? c2.GetString() ?? "" : "");
                list.Add(new ChatMessage(id, sid, rid, msg, ts));
            }
        }
        catch { }
        return list;
    }

    public static async Task<(bool Ok, string Error)> SendMessageAsync(DonutAccountSession account, string friendUserId, string text)
    {
        var clean = (text ?? "").Trim();
        if (!Guid.TryParse(friendUserId, out _) || string.IsNullOrEmpty(clean)) return (false, "Message cannot be empty.");
        if (clean.Length > 1000) clean = clean[..1000];
        var (ok, _, body) = await account.CallSupabaseAsync(HttpMethod.Post, "/rest/v1/donut_friend_messages", new
        {
            sender_id = account.UserId,
            recipient_id = friendUserId,
            body = clean
        });
        return ok ? (true, "") : (false, ExtractError(body, "Could not send message."));
    }
}

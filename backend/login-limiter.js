"use strict";

// Local protection for a single server process. For multiple replicas use a
// shared rate-limit store and edge protection.
function createLoginLimiter({
    windowMs = 15 * 60 * 1000,
    ipLimit = 60,
    accountIpLimit = 10,
    maxEntries = 20000,
    now = Date.now
} = {}) {
    const entries = new Map();
    let nextCleanup = 0;

    function cleanup(time) {
        if (time < nextCleanup) return;
        for (const [key, entry] of entries) {
            if (entry.expiresAt <= time) entries.delete(key);
        }
        nextCleanup = time + Math.min(windowMs, 60 * 1000);
    }

    function entryFor(key, time) {
        const existing = entries.get(key);
        if (existing && existing.expiresAt > time) return existing;
        if (existing) entries.delete(key);
        if (entries.size >= maxEntries) return null;
        const entry = { count: 0, expiresAt: time + windowMs };
        entries.set(key, entry);
        return entry;
    }

    return function limitLogin(req, res, next) {
        const time = now();
        cleanup(time);
        const ip = req.ip || req.socket?.remoteAddress || "unknown";
        const email = typeof req.body?.email === "string"
            ? req.body.email.trim().toLowerCase().slice(0, 254)
            : "";
        const ipEntry = entryFor(JSON.stringify(["ip", ip]), time);
        const reject = retryMs => {
            res.set("Retry-After", String(Math.max(1, Math.ceil(retryMs / 1000))));
            return res.status(429).json({
                mensagem: "Muitas tentativas. Aguarde alguns minutos e tente novamente."
            });
        };
        if (!ipEntry) return reject(windowMs);
        if (ipEntry.count >= ipLimit) return reject(ipEntry.expiresAt - time);
        ipEntry.count += 1;

        const accountEntry = entryFor(JSON.stringify(["account-ip", ip, email]), time);
        if (!accountEntry) return reject(windowMs);
        if (accountEntry.count >= accountIpLimit) {
            return reject(accountEntry.expiresAt - time);
        }
        accountEntry.count += 1;
        return next();
    };
}

module.exports = { createLoginLimiter };

// Vercel Serverless Function: POST /api/contact
// Handles Business Consultation, Customer Support, and Corporate/Investor form submissions
// via the Resend REST API. Requires RESEND_API_KEY in Vercel Environment Variables.

const FROM_EMAIL = process.env.LIFTFI_FROM_EMAIL || "Lift Fi <admin@liftfi.io>";
const PUBLIC_EMAIL = process.env.LIFTFI_PUBLIC_EMAIL || "admin@liftfi.io";
const ADMIN_EMAILS = (process.env.LIFTFI_ADMIN_EMAILS || "admin@liftfi.io")
    .split(",")
    .map((e) => e.trim())
    .filter(Boolean);
const REPLY_TO_EMAIL = process.env.LIFTFI_REPLY_TO_EMAIL || "admin@liftfi.io";
const SITE_URL = "https://www.liftfi.io";
const LOGO_URL = `${SITE_URL}/brand/liftfi/liftfi_horizontal_web.png`;

const BLACK = "#0A0A0A";
const CHARCOAL = "#2B2B2B";
const GOLD = "#C9A24B";
const CHAMPAGNE = "#D6B87A";

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

const escapeHtml = (value) =>
    String(value == null ? "" : value)
        .replace(/&/g, "&amp;")
        .replace(/</g, "&lt;")
        .replace(/>/g, "&gt;")
        .replace(/"/g, "&quot;")
        .replace(/'/g, "&#39;");

const stripNewlines = (value) =>
    String(value == null ? "" : value)
        .replace(/[\r\n]+/g, " ")
        .trim();

// Per-instance in-memory rate limiting (5 submissions per 10 minutes per IP)
const RATE_LIMIT_WINDOW_MS = 10 * 60 * 1000;
const RATE_LIMIT_MAX = 5;
const rateBuckets = new Map();

function isRateLimited(ip) {
    const now = Date.now();
    const bucket = (rateBuckets.get(ip) || []).filter((t) => now - t < RATE_LIMIT_WINDOW_MS);
    if (bucket.length >= RATE_LIMIT_MAX) {
        rateBuckets.set(ip, bucket);
        return true;
    }
    bucket.push(now);
    rateBuckets.set(ip, bucket);
    return false;
}

function getClientIp(req) {
    const realIp = req.headers["x-real-ip"];
    if (typeof realIp === "string" && realIp.trim()) return realIp.trim();
    const fwd = req.headers["x-forwarded-for"];
    if (typeof fwd === "string" && fwd.trim()) return fwd.split(",")[0].trim();
    return req.socket?.remoteAddress || "unknown";
}

async function sendResendEmail(apiKey, payload) {
    const response = await fetch("https://api.resend.com/emails", {
        method: "POST",
        headers: {
            Authorization: `Bearer ${apiKey}`,
            "Content-Type": "application/json",
        },
        body: JSON.stringify(payload),
    });
    const text = await response.text();
    if (!response.ok) {
        throw new Error(`Resend error ${response.status}: ${text}`);
    }
    try {
        return JSON.parse(text);
    } catch {
        return { raw: text };
    }
}

function classifyInquiry(fields) {
    const sourceLower = (fields.source || "").toLowerCase();
    const typeLower = (fields.inquiryType || "").toLowerCase();
    const serviceLower = (fields.serviceOfInterest || "").toLowerCase();

    const isCorporate =
        sourceLower.includes("corporate-holdings") ||
        typeLower === "investor" ||
        typeLower === "strategic partner" ||
        typeLower === "acquisition opportunity";

    if (isCorporate) {
        return {
            category: "corporate",
            heading: "New Corporate / Investor Inquiry",
            subject: `New Lift Fi Corporate / Investor Inquiry (${fields.inquiryType || "General"}) — ${fields.name}`,
        };
    }

    if (serviceLower === "billing and customer support") {
        return {
            category: "support",
            heading: "New Customer Support Inquiry",
            subject: `New Lift Fi Customer Support Inquiry — ${fields.name}`,
        };
    }

    return {
        category: "consulting",
        heading: "New Business Consultation Request",
        subject: `New Lift Fi Business Consultation Request — ${fields.name}`,
    };
}

function buildInternalEmail(fields, meta) {
    const rows = [
        ["Inquiry Category", meta.heading],
        ["Name", fields.name],
        ...(fields.company ? [["Company", fields.company]] : []),
        ["Email", fields.email],
        ["Phone", fields.phone || "—"],
        ...(fields.serviceOfInterest ? [["Service / Topic", fields.serviceOfInterest]] : []),
        ["Inquiry Type", fields.inquiryType || "—"],
        ["Details", fields.message],
        ["Source", fields.source || "www.liftfi.io"],
        ["Submitted", fields.timestamp],
    ];

    const text = [meta.heading, ""]
        .concat(rows.map(([label, value]) => `${label}:\n${value}\n`))
        .join("\n");

    const rowsHtml = rows
        .map(
            ([label, value]) => `
        <tr>
            <td style="padding:10px 16px 2px;font-family:Arial,Helvetica,sans-serif;font-size:11px;letter-spacing:2px;text-transform:uppercase;color:${GOLD};">${escapeHtml(label)}</td>
        </tr>
        <tr>
            <td style="padding:0 16px 12px;font-family:Arial,Helvetica,sans-serif;font-size:15px;line-height:1.6;color:${CHARCOAL};white-space:pre-wrap;">${escapeHtml(value)}</td>
        </tr>`
        )
        .join("");

    const html = `<!DOCTYPE html>
<html>
<body style="margin:0;padding:0;background-color:#F4F3F0;">
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background-color:#F4F3F0;padding:24px 0;">
        <tr><td align="center">
            <table role="presentation" width="600" cellpadding="0" cellspacing="0" style="max-width:600px;width:100%;">
                <tr>
                    <td style="background-color:${BLACK};padding:24px;text-align:center;">
                        <img src="${LOGO_URL}" alt="Lift Fi — Lift Financial Holdings LLC" width="220" style="display:inline-block;width:220px;max-width:80%;height:auto;border:0;">
                    </td>
                </tr>
                <tr><td style="background-color:${GOLD};height:3px;line-height:3px;font-size:0;">&nbsp;</td></tr>
                <tr>
                    <td style="background-color:#FFFFFF;padding:20px 8px;">
                        <table role="presentation" width="100%" cellpadding="0" cellspacing="0">
                            <tr>
                                <td style="padding:4px 16px 14px;font-family:Georgia,'Times New Roman',serif;font-size:22px;color:${BLACK};">${escapeHtml(meta.heading)}</td>
                            </tr>
                            ${rowsHtml}
                        </table>
                    </td>
                </tr>
                <tr>
                    <td style="background-color:${BLACK};padding:18px 24px;text-align:center;font-family:Arial,Helvetica,sans-serif;font-size:12px;color:${CHAMPAGNE};">
                        Lift Financial Holdings LLC &nbsp;|&nbsp; ${PUBLIC_EMAIL} &nbsp;|&nbsp; www.liftfi.io
                    </td>
                </tr>
            </table>
        </td></tr>
    </table>
</body>
</html>`;

    return { text, html };
}

function buildConfirmationEmail(fields, meta) {
    const firstName = stripNewlines(fields.name).split(/\s+/)[0] || "there";

    let introLine;
    let followUpLine;
    let subject;

    if (meta.category === "corporate") {
        subject = "We Received Your Lift Financial Holdings Inquiry";
        introLine =
            "We received your corporate inquiry and our leadership team will review it shortly. Lift Financial Holdings LLC organizes ownership interests, governance, and long-term strategic growth across its private holding company ecosystem.";
        followUpLine =
            "If your message concerns strategic partnerships, acquisitions, or investor diligence, we will follow up with appropriate next steps.";
    } else if (meta.category === "support") {
        subject = "We Received Your Lift Fi Support Request";
        introLine =
            "We received your billing or customer support inquiry and our administrative team will review it promptly.";
        followUpLine =
            "We will respond directly with the requested information or next steps. For urgent assistance, you may also call +1 (281) 310-1114.";
    } else {
        subject = "We Received Your Lift Fi Consultation Request";
        introLine =
            "We received your business management and consulting inquiry and our team will review your project details shortly. Lift Financial Holdings LLC provides fee-based business management, administrative consulting, technology integration, and operational support services (NAICS 541611).";
        followUpLine =
            "We will follow up to discuss your scope, engagement model, and next steps toward a written custom proposal.";
    }

    const text = [
        `Hi ${firstName},`,
        "",
        "Thank you for contacting Lift Financial Holdings LLC.",
        "",
        introLine,
        "",
        followUpLine,
        "",
        `You can reply directly to this email or contact us at ${PUBLIC_EMAIL} or +1 (281) 310-1114.`,
        "",
        "Best regards,",
        "Lift Fi",
        "Lift Financial Holdings LLC",
        "Houston, Texas, United States",
        PUBLIC_EMAIL,
        "www.liftfi.io",
    ].join("\n");

    const html = `<!DOCTYPE html>
<html>
<body style="margin:0;padding:0;background-color:#F4F3F0;">
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background-color:#F4F3F0;padding:24px 0;">
        <tr><td align="center">
            <table role="presentation" width="600" cellpadding="0" cellspacing="0" style="max-width:600px;width:100%;">
                <tr>
                    <td style="background-color:${BLACK};padding:28px 24px;text-align:center;">
                        <img src="${LOGO_URL}" alt="Lift Fi — Lift Financial Holdings LLC" width="240" style="display:inline-block;width:240px;max-width:85%;height:auto;border:0;">
                    </td>
                </tr>
                <tr><td style="background-color:${GOLD};height:3px;line-height:3px;font-size:0;">&nbsp;</td></tr>
                <tr>
                    <td style="background-color:#FFFFFF;padding:32px 32px 24px;font-family:Arial,Helvetica,sans-serif;font-size:15px;line-height:1.7;color:${CHARCOAL};">
                        <p style="margin:0 0 16px;">Hi ${escapeHtml(firstName)},</p>
                        <p style="margin:0 0 16px;">Thank you for contacting Lift Financial Holdings LLC.</p>
                        <p style="margin:0 0 16px;">${escapeHtml(introLine)}</p>
                        <p style="margin:0 0 16px;">${escapeHtml(followUpLine)}</p>
                        <p style="margin:0 0 24px;">You can reply directly to this email or reach us at <a href="mailto:${PUBLIC_EMAIL}" style="color:${GOLD};text-decoration:none;">${PUBLIC_EMAIL}</a> or +1 (281) 310-1114.</p>
                        <p style="margin:0;">Best regards,<br>
                        <span style="font-family:Georgia,'Times New Roman',serif;font-size:17px;color:${BLACK};">Lift Fi</span><br>
                        <span style="font-size:13px;color:${CHARCOAL};">Lift Financial Holdings LLC &mdash; Houston, Texas</span></p>
                    </td>
                </tr>
                <tr>
                    <td style="background-color:${BLACK};padding:18px 24px;text-align:center;font-family:Arial,Helvetica,sans-serif;font-size:12px;color:${CHAMPAGNE};">
                        Lift Financial Holdings LLC &nbsp;|&nbsp; <a href="mailto:${PUBLIC_EMAIL}" style="color:${CHAMPAGNE};text-decoration:none;">${PUBLIC_EMAIL}</a> &nbsp;|&nbsp; <a href="${SITE_URL}" style="color:${CHAMPAGNE};text-decoration:none;">www.liftfi.io</a>
                    </td>
                </tr>
            </table>
        </td></tr>
    </table>
</body>
</html>`;

    return { subject, text, html };
}

module.exports = async function handler(req, res) {
    res.setHeader("Cache-Control", "no-store");

    if (req.method === "OPTIONS") {
        return res.status(204).end();
    }

    if (req.method !== "POST") {
        res.setHeader("Allow", "POST, OPTIONS");
        return res.status(405).json({ ok: false, error: "Method not allowed." });
    }

    try {
        const body = typeof req.body === "string" ? JSON.parse(req.body || "{}") : req.body || {};

        // Honeypot: bots fill this hidden field; silently accept without sending email
        if (typeof body.website === "string" && body.website.trim() !== "") {
            return res.status(200).json({ ok: true });
        }

        const ip = getClientIp(req);
        if (isRateLimited(ip)) {
            return res.status(429).json({
                ok: false,
                error: "Too many submissions. Please try again in a few minutes or email admin@liftfi.io directly.",
            });
        }

        const name = stripNewlines(body.name).slice(0, 200);
        const company = stripNewlines(body.company).slice(0, 200);
        const email = stripNewlines(body.email).slice(0, 320);
        const phone = stripNewlines(body.phone).slice(0, 50);
        const serviceOfInterest = stripNewlines(body.serviceOfInterest).slice(0, 150);
        const inquiryType =
            stripNewlines(body.inquiryType).slice(0, 120) ||
            (serviceOfInterest ? `Business Consulting — ${serviceOfInterest}` : "General");
        const message = String(body.message || "").trim().slice(0, 5000);
        const source = stripNewlines(body.source).slice(0, 200) || "www.liftfi.io";

        // Server-side validation
        const errors = [];
        if (name.length < 2) errors.push("Please enter your full name.");
        if (!EMAIL_RE.test(email)) errors.push("Please enter a valid email address.");
        if (message.length < 10) errors.push("Please include a brief message (at least 10 characters).");
        if (errors.length) {
            return res.status(400).json({ ok: false, error: errors[0] });
        }

        const apiKey = (process.env.RESEND_API_KEY || "").trim();
        if (!apiKey) {
            return res.status(503).json({
                ok: false,
                error: `Online form delivery is being finalized. Please email ${PUBLIC_EMAIL} directly or call +1 (281) 310-1114.`,
            });
        }

        const timestamp =
            new Date().toLocaleString("en-US", {
                timeZone: "America/Chicago",
                dateStyle: "long",
                timeStyle: "short",
            }) + " (Central Time)";

        const fields = { name, company, email, phone, serviceOfInterest, inquiryType, message, source, timestamp };
        const meta = classifyInquiry(fields);

        // 1) Internal notification to admin@liftfi.io (Reply-To: submitter)
        const internal = buildInternalEmail(fields, meta);
        await sendResendEmail(apiKey, {
            from: FROM_EMAIL,
            to: ADMIN_EMAILS,
            reply_to: email,
            subject: meta.subject,
            html: internal.html,
            text: internal.text,
        });

        // 2) Branded confirmation email to submitter (non-blocking if it fails)
        try {
            const confirmation = buildConfirmationEmail(fields, meta);
            await sendResendEmail(apiKey, {
                from: FROM_EMAIL,
                to: [email],
                reply_to: REPLY_TO_EMAIL,
                subject: confirmation.subject,
                html: confirmation.html,
                text: confirmation.text,
            });
        } catch (confirmErr) {
            console.error("Confirmation email failed (lead was still delivered):", confirmErr.message);
        }

        return res.status(200).json({ ok: true });
    } catch (err) {
        console.error("Contact API error:", err.message);
        return res.status(502).json({
            ok: false,
            error: `We could not submit your inquiry right now. Please email ${PUBLIC_EMAIL} directly or call +1 (281) 310-1114.`,
        });
    }
};

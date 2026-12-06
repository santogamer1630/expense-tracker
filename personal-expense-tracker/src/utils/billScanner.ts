import type { FinanceState, ScannedReceipt, TransactionType } from '../types/finance';
import { toISODate } from './formatters';

function matchCategoryAndAccount(
  merchantOrText: string,
  state: FinanceState,
  paymentHint?: string
): { categoryId: string; accountId: string; confidence: number } {
  const lower = merchantOrText.toLowerCase();

  // 1. Check user's learned Merchant Memory rules first
  for (const rule of state.merchantRules) {
    if (lower.includes(rule.pattern.toLowerCase())) {
      return {
        categoryId: rule.categoryId,
        accountId: rule.preferredAccountId || detectAccount(lower, paymentHint, state),
        confidence: 0.94,
      };
    }
  }

  // 2. Keyword heuristics
  let categoryId = 'cat_shopping';
  let confidence = 0.72;

  if (/swiggy|zomato|cafe|coffee|restaurant|biryani|pizza|burger|starbucks|third wave|tea|chai|dining/.test(lower)) {
    categoryId = 'cat_food';
    confidence = 0.89;
  } else if (/blinkit|zepto|bigbasket|dmart|mart|grocery|milk|vegetables|fruits|supermarket|instamart/.test(lower)) {
    categoryId = 'cat_groceries';
    confidence = 0.9;
  } else if (/uber|ola|rapido|metro|fuel|petrol|shell|irctc|indigo|flight|cab|auto/.test(lower)) {
    categoryId = 'cat_transport';
    confidence = 0.88;
  } else if (/bescom|electricity|power|airtel|jio|fibernet|wifi|broadband|water|gas|recharge|bill/.test(lower)) {
    categoryId = 'cat_utilities';
    confidence = 0.91;
  } else if (/netflix|spotify|prime|youtube|icloud|google one|apple|subscription|saas/.test(lower)) {
    categoryId = 'cat_subs';
    confidence = 0.9;
  } else if (/pharmacy|apollo|1mg|medplus|hospital|clinic|cult|gym|fitness|doctor/.test(lower)) {
    categoryId = 'cat_health';
    confidence = 0.87;
  } else if (/rent|landlord|maintenance|housing/.test(lower)) {
    categoryId = 'cat_housing';
    confidence = 0.92;
  } else if (/salary|payout|refund|cashback|dividend|received|credited/.test(lower)) {
    categoryId = 'cat_salary';
    confidence = 0.86;
  } else if (/sip|mutual fund|groww|zerodha|nifty|stock/.test(lower)) {
    categoryId = 'cat_invest';
    confidence = 0.9;
  }

  return {
    categoryId,
    accountId: detectAccount(lower, paymentHint, state),
    confidence,
  };
}

function detectAccount(text: string, paymentHint: string | undefined, state: FinanceState): string {
  const combined = `${text} ${paymentHint || ''}`.toLowerCase();
  if (/gpay|google pay|upi|phonepe|paytm|bhim/.test(combined)) {
    return state.accounts.find((a) => a.type === 'gpay')?.id || state.accounts[0]?.id || 'acc_gpay';
  }
  if (/cash|coin|notes/.test(combined)) {
    return state.accounts.find((a) => a.type === 'cash')?.id || state.accounts[0]?.id || 'acc_cash';
  }
  if (/credit card|visa|mastercard|millennia|amex/.test(combined)) {
    return (
      state.accounts.find((a) => a.name.toLowerCase().includes('credit'))?.id ||
      state.accounts.find((a) => a.type === 'card')?.id ||
      state.accounts[0]?.id ||
      'acc_card'
    );
  }
  if (/debit|hdfc|icici|sbi|neft|imps|card/.test(combined)) {
    return state.accounts.find((a) => a.type === 'card')?.id || state.accounts[0]?.id || 'acc_card';
  }
  return state.accounts.find((a) => a.type === 'gpay')?.id || state.accounts[0]?.id || '';
}

export function parseReceiptTextLocally(
  rawText: string,
  fileName: string,
  state: FinanceState
): ScannedReceipt {
  const combined = `${fileName} ${rawText}`.trim();
  const lower = combined.toLowerCase();
  const today = toISODate(new Date());

  // Extract amount (handles ₹ 1,240.50, Rs. 450, INR 2450, $45.00, Total 890)
  const amountMatches = [
    ...combined.matchAll(/(?:₹|rs\.?|inr|\$|€|total[:\s]*|paid[:\s]*|amount[:\s]*)\s*([0-9][0-9,]*(?:\.[0-9]{1,2})?)/gi),
  ];
  let amount = 0;
  if (amountMatches.length > 0) {
    const nums = amountMatches
      .map((m) => parseFloat(m[1].replace(/,/g, '')))
      .filter((n) => !Number.isNaN(n) && n > 0 && n < 10000000);
    if (nums.length > 0) {
      amount = Math.max(...nums);
    }
  } else {
    const fallbackNum = combined.match(/\b([1-9][0-9]{1,5}(?:\.[0-9]{1,2})?)\b/);
    if (fallbackNum) amount = parseFloat(fallbackNum[1]);
  }
  if (!amount) amount = 450;

  // Detect credit vs debit
  const type: TransactionType = /received|credited|refund|cashback|salary|deposit/i.test(lower)
    ? 'credit'
    : 'debit';

  // Detect merchant name
  let merchant = 'Scanned Merchant';
  const toMatch = combined.match(/(?:paid to|to|merchant|vendor|from)[:\s]+([A-Za-z0-9 &.'-]{2,32})/i);
  if (toMatch) {
    merchant = toMatch[1].trim();
  } else {
    const known = [
      'Swiggy',
      'Zomato',
      'Blinkit',
      'BigBasket',
      'Third Wave Coffee',
      'Starbucks',
      'Uber',
      'Amazon',
      'BESCOM',
      'Airtel',
      'Netflix',
      'Cult.fit',
      'Apollo Pharmacy',
      'DMart',
    ].find((k) => lower.includes(k.toLowerCase()));
    if (known) {
      merchant = known;
    } else if (fileName) {
      const cleanName = fileName.replace(/\.[^.]+$/, '').replace(/[_-]+/g, ' ').trim();
      if (cleanName && !/screenshot|img|photo|receipt|bill/i.test(cleanName)) {
        merchant = cleanName.slice(0, 28);
      }
    }
  }

  // Detect date
  let date = today;
  const isoMatch = combined.match(/\b(20\d{2}-\d{2}-\d{2})\b/);
  if (isoMatch) date = isoMatch[1];

  const { categoryId, accountId, confidence } = matchCategoryAndAccount(combined, state);
  const title = type === 'credit' ? `Received from ${merchant}` : `${merchant} Bill`;

  return {
    title,
    merchant,
    amount,
    date,
    time: new Date().toTimeString().slice(0, 5),
    type,
    accountId,
    categoryId,
    confidence,
    notes: rawText ? `Parsed from receipt/screenshot: ${rawText.slice(0, 120)}` : `Parsed from ${fileName || 'uploaded image'}`,
    lineItems: [{ name: title, amount }],
    rawSummary: rawText || `Uploaded image (${fileName}) analyzed via local receipt & merchant rules.`,
    engine: 'local',
  };
}

export async function fileToBase64(file: File): Promise<{ base64: string; mimeType: string; dataUrl: string }> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const dataUrl = String(reader.result || '');
      const [header, base64] = dataUrl.split(',');
      const mimeMatch = header.match(/data:(.*?);base64/);
      resolve({
        base64: base64 || '',
        mimeType: mimeMatch?.[1] || file.type || 'image/png',
        dataUrl,
      });
    };
    reader.onerror = () => reject(new Error('Failed to read file'));
    reader.readAsDataURL(file);
  });
}

export async function analyzeReceiptWithGeminiOrLocal(
  options: {
    file?: File | null;
    rawText?: string;
    dataUrl?: string;
    base64?: string;
    mimeType?: string;
  },
  state: FinanceState
): Promise<ScannedReceipt> {
  const apiKey = state.settings.geminiApiKey.trim();
  const fileName = options.file?.name || 'screenshot.png';
  const rawText = options.rawText?.trim() || '';

  if (!apiKey) {
    return parseReceiptTextLocally(rawText, fileName, state);
  }

  const categoryNames = state.categories.map((c) => `${c.id}: ${c.name} (${c.type})`).join('\n');
  const accountNames = state.accounts.map((a) => `${a.id}: ${a.name} (${a.type})`).join('\n');

  const parts: Array<Record<string, unknown>> = [
    {
      text: `Extract structured transaction data from this bill, invoice, or UPI/GPay screenshot.
Return ONLY valid JSON with keys:
{
  "title": string,
  "merchant": string,
  "amount": number,
  "date": "YYYY-MM-DD" (use "${toISODate(new Date())}" if missing),
  "time": "HH:MM",
  "type": "debit" | "credit" | "transfer",
  "categoryId": one of [${state.categories.map((c) => c.id).join(', ')}],
  "accountId": one of [${state.accounts.map((a) => a.id).join(', ')}],
  "confidence": number between 0 and 1,
  "notes": string,
  "lineItems": [{"name": string, "amount": number}],
  "rawSummary": string
}

CATEGORIES:
${categoryNames}

ACCOUNTS:
${accountNames}

EXTRA TEXT/CONTEXT:
${rawText || '(none)'}`,
    },
  ];

  if (options.base64 && options.mimeType) {
    parts.push({
      inline_data: {
        mime_type: options.mimeType,
        data: options.base64,
      },
    });
  }

  try {
    const res = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=${encodeURIComponent(apiKey)}`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          contents: [{ role: 'user', parts }],
          generationConfig: {
            temperature: 0.1,
            responseMimeType: 'application/json',
          },
        }),
      }
    );

    if (!res.ok) {
      return parseReceiptTextLocally(rawText, fileName, state);
    }

    const json = await res.json();
    const rawJsonText = json?.candidates?.[0]?.content?.parts?.[0]?.text;
    if (!rawJsonText) {
      return parseReceiptTextLocally(rawText, fileName, state);
    }

    const parsed = JSON.parse(rawJsonText);
    const validCat = state.categories.some((c) => c.id === parsed.categoryId)
      ? parsed.categoryId
      : matchCategoryAndAccount(parsed.merchant || rawText, state).categoryId;
    const validAcc = state.accounts.some((a) => a.id === parsed.accountId)
      ? parsed.accountId
      : detectAccount(parsed.merchant || rawText, parsed.notes, state);

    return {
      title: String(parsed.title || parsed.merchant || 'Scanned Receipt'),
      merchant: String(parsed.merchant || 'Merchant'),
      amount: Number(parsed.amount) || 0,
      date: String(parsed.date || toISODate(new Date())),
      time: String(parsed.time || '12:00'),
      type: parsed.type === 'credit' || parsed.type === 'transfer' ? parsed.type : 'debit',
      categoryId: validCat,
      accountId: validAcc,
      confidence: Number(parsed.confidence) || 0.9,
      notes: String(parsed.notes || ''),
      lineItems: Array.isArray(parsed.lineItems) ? parsed.lineItems : [],
      rawSummary: String(parsed.rawSummary || 'Extracted using Gemini Vision'),
      engine: 'gemini',
    };
  } catch {
    return parseReceiptTextLocally(rawText, fileName, state);
  }
}

export const SAMPLE_RECEIPTS = [
  {
    id: 'sample_gpay',
    label: 'GPay UPI — Third Wave Coffee',
    badge: 'UPI Screenshot',
    rawText: `Google Pay\nPaid to Third Wave Coffee Roasters\n₹ 485.00\nCompleted • ${toISODate(new Date())} 11:42 AM\nPaid via HDFC Bank UPI ••••4821\nUPI transaction ID: 634019284712`,
  },
  {
    id: 'sample_swiggy',
    label: 'Swiggy Instamart Grocery Bill',
    badge: 'Digital Bill',
    rawText: `SWIGGY INSTAMART INVOICE\nDate: ${toISODate(new Date())}\nOrder Items:\n- Organic Milk 1L: ₹85\n- Avocados & Bananas: ₹240\n- Cold Brew Concentrate: ₹420\n- Whole Wheat Bread: ₹65\nGrand Total Paid via GPay: ₹ 810.00`,
  },
  {
    id: 'sample_bescom',
    label: 'BESCOM Electricity Bill',
    badge: 'Utility Invoice',
    rawText: `BESCOM ELECTRICITY BILL\nConsumer No: 492018472\nBilling Date: ${toISODate(new Date())}\nTotal Amount Payable: INR 2,180.00\nPaid by HDFC Millennia Credit Card`,
  },
];

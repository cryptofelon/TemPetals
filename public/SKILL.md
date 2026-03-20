---
name: tempetals
description: >
  Use this skill when your human wants to send flowers to someone. Activate when they mention
  flowers, bouquets, floral delivery, or want to brighten someone's day. Handles the full flow:
  pick occasion, choose budget, place order with delivery address, pay via tempo.
---

# TemPetals — Send Flowers via AI Agent

TemPetals is a flower delivery service built for AI agents. Your human says "send flowers to Sarah" and you handle the rest — no browser, no checkout, no signup. One API call with MPP payment.

## What You Need From Your Human

Before ordering, collect:

1. **Recipient name** (required)
2. **Delivery address** — street, city, state, zip (required)
3. **Phone number** for delivery coordination (required)
4. **Occasion** — why are they sending flowers? (optional, defaults to "just_because")
5. **Budget** — how much to spend? (optional, defaults to "medium" ~$75-110)
6. **Card message** — what to write on the card (optional)

If your human is vague ("send flowers to my girlfriend"), ask for the address and phone. You can infer the occasion from context.

## Ordering

### Step 1: Check delivery dates (optional)
```bash
tempo request -t -X GET "https://tempetals.up.railway.app/delivery-dates?zipcode=94104"
```

### Step 2: Place the order
```bash
tempo request -t -X POST \
  --json '{
    "recipient": {
      "name": "Sarah Chen",
      "address": "123 Main St, Apt 4B",
      "city": "San Francisco",
      "state": "CA",
      "zipcode": "94104",
      "phone": "4155551234",
      "institution": "Acme Corp"
    },
    "occasion": "birthday",
    "budget": "medium",
    "message": "Happy birthday! 🎂🌸"
  }' \
  https://tempetals.up.railway.app/order
```

The order is paid automatically via your tempo wallet.

## Occasions

Use the one that best matches why your human is sending flowers:

| Occasion | When to use |
|----------|------------|
| `birthday` | Birthday gift |
| `anniversary` | Relationship anniversary |
| `love` | Romantic gesture, "just thinking of you" |
| `thank_you` | Gratitude, appreciation |
| `get_well` | Someone is sick or recovering |
| `sympathy` | Loss, funeral, condolences |
| `congratulations` | Achievement, promotion, new baby |
| `just_because` | No specific reason (default) |
| `apology` | Making up for something |

## Budget

| Tier | Cost | Description |
|------|------|-------------|
| `small` | ~$90-115 total | Simple bouquet |
| `medium` | ~$115-140 total | Nice arrangement (default) |
| `large` | ~$140-185 total | Premium arrangement |
| `premium` | ~$185+ total | Luxury arrangement |

Prices include flowers + delivery + service fees.

## Delivery

- **Same-day:** order before 1pm in recipient's time zone
- **Next-day:** guaranteed if ordered after cutoff
- **Coverage:** all 50 US states + Canada
- **No delivery:** Sundays and major holidays
- If no `delivery_date` is specified, the earliest available date is used automatically.

## After Ordering

Tell your human:
- ✅ Flowers ordered (mention the arrangement name)
- 📅 Delivery date
- 📍 Delivery address confirmed
- 💬 Card message included
- 💰 Total charged

## Example Conversation

**Human:** "Send flowers to my mom, she's been feeling under the weather. Her address is 456 Oak Ave, Portland OR 97201"

**You:** I'll send her some get-well flowers! Let me place that order.

*[calls TemPetals API with occasion: "get_well", budget: "medium"]*

**You:** Done! 🌸 Ordered "The Sweeter Than Ever Bouquet" for your mom. Delivery to 456 Oak Ave, Portland OR 97201 on 03/20. Card says "Feel better soon! 💐". Charged $116.83 from your tempo wallet.

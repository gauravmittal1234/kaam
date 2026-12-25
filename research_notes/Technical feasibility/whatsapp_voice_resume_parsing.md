# WhatsApp link, voice intro, resume parsing (fetched 25 Dec 2026)

Condensed from the research report. "Secondary" = not confirmed on the vendor's own page.

## WhatsApp
- Click to chat: `https://wa.me/<number>?text=<encoded>` opens a chat with the text pre-filled; the user sends it themself. Needs the recipient's number in international format and an active WhatsApp account. Text only. https://faq.whatsapp.com/5913398998672934/?locale=en_US
- Business Platform: may contact a person only with their number and "opt-in permission from the recipient"; conversations start only with an approved template; must not "mislead, spam, or surprise people". A pitch to a hiring manager who never opted in fails the opt-in rule. https://whatsappbusiness.com/policy/
- Notifications to the platform's own opted-in candidates ("you got a reply") fit the utility category. https://developers.facebook.com/documentation/business-messaging/whatsapp/templates/template-categorization
- India rates (secondary): marketing Rs 0.8631, utility Rs 0.115, authentication Rs 0.115 per message before GST. https://myoperator.com/blog/whatsapp-business-api-pricing-india-2026
- Since 1 Oct 2026 utility templates inside a service window are charged; service messages free for the first 1,000 per number per month. https://developers.facebook.com/documentation/business-messaging/whatsapp/pricing.md
- Indian accounts must bill in INR by 31 Dec 2026. https://developers.facebook.com/docs/whatsapp/pricing

## Voice intro
- Browser recording (MediaRecorder): Chrome 49+, Firefox 29+, Safari 14.1+, iOS Safari 14.5+; check `MediaRecorder.isTypeSupported()` at runtime. https://caniuse.com/mediarecorder , https://developer.mozilla.org/en-US/docs/Web/API/MediaRecorder
- ElevenLabs: $0.04 per 1K chars (Flash/Turbo), $0.08 (Multilingual v2, v3, v4); instant clone via API; Hindi yes; Indian English not listed as a variant; requires "explicit and informed consent", no under-18 recordings. https://elevenlabs.io/pricing/api , https://elevenlabs.io/use-policy
- Cartesia: 1 credit per char; $5 for 100K credits, $49 for 1.25M; instant clone from a 10-60 s clip on paid plans; Hindi yes; no en-IN listed. https://cartesia.ai/pricing
- Sarvam AI: voice cloning Rs 2 per 1K chars (beta, 10-15 s clip); Bulbul V3 Rs 3 per 1K; hi-IN and en-IN. "Voice cloning requires consent." https://www.sarvam.ai/api-pricing , https://docs.sarvam.ai/api/api-guides-tutorials/voice-cloning/overview.md
- Law: Arijit Singh v. Codible Ventures (Bombay HC, 2024, interim) treats voice as a protectable personality attribute; concerns use without consent. https://www.wipo.int/en/web/wipo-magazine/articles/ai-voice-cloning-how-a-bollywood-veteran-set-a-legal-precedent-73631

## Resume parsing
- Affinda: from US$3,600 a year for 66,000 documents (about $0.055 each); sold for building into HR products. https://www.affinda.com/resume-parser
- Textkernel: 500 free credits; from $99 a month. https://www.textkernel.com/pricing/
- RChilli: quote only. https://www.rchilli.com/pricing
- Claude API reads PDFs directly (128 MB per request, 600 pages). https://platform.claude.com/docs/en/build-with-claude/pdf-support
- Gemini API reads PDFs directly (50 MB, 1,000 pages). https://aistudio.google.com/docs/document-processing
- Accuracy: Affinda's own benchmark 97%+ contact fields, 87-88% work history, 85-90% education. Claude docs warn of mistakes on low-quality, rotated or very small images.

## Not confirmed
- Meta's own India rate table; service-message price past the free tier.
- Whether ElevenLabs or Cartesia clones keep an Indian-English accent; whether Sarvam cloning supports en-IN.
- Textkernel credits per parse; any vendor statement on multi-column or design-heavy resumes.
- DPDP treatment of voice data.

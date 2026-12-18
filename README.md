# Crypto Flow — Market Intelligence Dashboard

لوحة مراقبة سوق العملات الرقمية، وليست دفتر صفقات. واجهة عربية RTL مصممة للهاتف والويب.

## ما يعمل في هذه النسخة
- أسعار BTC وETH وSOL ومعلومات 24 ساعة من Binance Spot.
- اختيار أزواج USDT وأطر زمنية متعددة.
- شموع OHLCV مرسومة محلياً.
- دفتر أوامر Binance (أفضل 20 مستوى) ونسبة عمق الشراء/البيع.
- رصد جدران السيولة الكبيرة نسبياً من مستويات دفتر الأوامر، مع قيمة كل مستوى وبعده عن السعر.
- بث WebSocket للصفقات وعمق دفتر الأوامر.
- CVD تقريبي من الشموع المحمّلة، وOBV محسوب من بيانات الحجم.
- دعم ومقاومة آليان عبر القمم والقيعان المحورية.
- رصد الصفقات الكبيرة نسبياً وفق عتبة إحصائية.
- مقارنة سعرية مع Bybit Spot عند توفر واجهته العامة.

## حدود مهمة
- هذه واجهة أولية للقراءة فقط؛ لا تنفذ صفقات ولا تطلب مفاتيح أو صلاحيات حساب.
- «الصفقات الكبيرة» تعني صفقات كبيرة نسبياً على دفتر تداول المنصة، ولا تكشف هوية المتداول أو محفظته.
- CVD هنا تقدير من بيانات الشموع المحملة؛ ليس تدفقاً تاريخياً كاملاً للمنصة.
- جدران السيولة محسوبة من لقطة دفتر الأوامر الحالية وبعتبة إحصائية دنيا؛ قد تُلغى الأوامر ولا تثبت دعماً أو مقاومة.
- مستويات الدعم والمقاومة ناتجة عن pivot highs/lows آلياً، وليست ضماناً.
- مقارنة Bybit وBinance مقارنة سعرية فقط وليست قياساً موحداً للسيولة.
- on-chain لـ Bitcoin وEthereum وSolana غير موصول في هذه النسخة. لن نعرض تدفقات أو عناوين حيتان وهمية.
- واجهات API العامة تخضع للتوافر وحدود الطلبات وقد تتعطل أو تمنع الاتصالات من بعض الشبكات.

## التشغيل
انشر الملفات على استضافة HTTPS ثابتة أو شغّل خادماً محلياً. افتح index.html عبر خادم، لأن WebSocket وService Worker لا يعملان بصورة موثوقة عبر file://.

## المرحلة التالية
1. اختبارات حساب المؤشرات والتعامل مع انقطاع API.
2. توصيل مزود on-chain لكل شبكة مع توثيق دقة التصنيف وحدود الخطة المجانية.
3. إضافة Open Interest وFunding Rate ومصادر مشتقات موثوقة.
4. تنبيهات قابلة للضبط وتخزين إعدادات المستخدم.
5. اختبار Android ثم التغليف إلى APK.

## On-chain whale monitor and AI assistant (new)
- Cloudflare Worker source: `worker/index.js`; deploy with `wrangler deploy`.
- BTC feed reads recent pending transactions from mempool.space and flags transactions whose aggregate outputs meet the 25 BTC threshold. This is an on-chain transaction-size alert, not an identified wallet owner or proof of exchange flow.
- ETH feed reads latest public transactions from Blockscout and flags transfers of at least 100 ETH. Provider availability and transaction indexing may vary.
- Solana is explicitly not connected in this build; a dedicated indexed provider and credentials are required for reliable large-wallet/transfer classification.
- The AI chat proxies requests through the Worker to OpenAI. Set `OPENAI_API_KEY` as a Cloudflare Worker secret; optionally set `OPENAI_MODEL`. The key must never be embedded in the Android app or repository.
- In the app, save the deployed Worker HTTPS URL in the AI panel. Text chat uses current visible market context; speech input/output depends on browser speech support.
- This is an on-demand conversational analyst with periodic in-app refresh of whale feeds, not an autonomous 24/7 background agent or push-alert service. Background monitoring and notifications require a deployed scheduled Worker plus a notification destination.

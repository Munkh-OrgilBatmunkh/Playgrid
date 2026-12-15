# PLAYGRID

Монголын тоглоомын кредит цэнэглэх сайт. Тоглогч тоглоомоо сонгож, тоглоомын ID-гаа оруулаад **QPay**-ээр төлнө. Худалдан авалт болгоноос оноо, купон, амжилт цуглуулна. Админ нь тоглоом, багц, хямдрал, захиалга, хэрэглэгчээ дотоод удирдлагын самбараас удирдана.

**React 19**, **Vite**, **Supabase** (Postgres, Auth, Storage, Edge Functions) ашиглан хийсэн. Төлбөрийг [Botxon](https://botxon.chat) QPay gateway-ээр дамжуулна.

## Боломжууд

**Дэлгүүр**

- Тоглоомыг категори, tag-аар шүүх, нэрээр хайх, хуудаслах
- Нүүр хуудсанд онцлох carousel, сонгосон тоглоомын постер дээр Best Seller тэмдэг
- Цэнэглэх урсгал: багц сонгох, тоглоом бүрийн өөрийн форматаар ID шалгах, найздаа бэлэглэх сонголт
- Цайвар ба харанхуй загвар, бүх төхөөрөмжид тохирсон дэлгэц

**Төлбөр (Botxon-оор дамжсан QPay)**

- Жинхэнэ QPay нэхэмжлэл: QR код, гар утсан дээр банкны апп нээх холбоос
- Төлбөр webhook-оор автоматаар баталгаажна, нөөц болгож polling ажиллана
- Төлөх дүнг үргэлж өгөгдлийн сангийн захиалгаас авна, хөтөчөөс хэзээ ч авахгүй
- Оноогоор бүрэн хөнгөлөгдсөн захиалгыг сервер талаар баталгаажуулна

**Оноо ба шагнал**

- Худалдан авалт бүрд оноо, түвшин ахихад оноо цуглуулах хурд нэмэгдэнэ:

  | Түвшин   | Нийт оноо | Үржвэр |
  | -------- | --------- | ------ |
  | Bronze   | 0         | 1.0x   |
  | Silver   | 1,000     | 1.25x  |
  | Gold     | 5,000     | 1.5x   |
  | Platinum | 20,000    | 2.0x   |

- Өдөр бүрийн азын хүрд (оноо эсвэл купон), купон код, амжилтууд
- Цуглуулсан оноогоо төлбөр дээр хөнгөлөлт болгон ашиглах

**Хямдрал**

- Happy Hour: нэг тоглоом эсвэл бүх тоглоомд цаг заасан хувийн хямдрал (Улаанбаатарын цагаар, шөнө дундыг дамжиж болно)
- Купон код: нэг удаа ашиглагдах хувийн хямдрал, Happy Hour-ийн үнэ дээр нэмж үйлчилнэ

**Админ самбар**

- Борлуулалтын статистик
- Тоглоом, багц нэмэх, засах, нуух, cover болон постер зураг оруулах
- Best Seller болон Онцлох тоглоомыг сонгох
- Happy Hour, купон кодыг удирдах
- Захиалга харах, хэрэглэгчдийг удирдах

## Ашигласан технологи

| Хэсэг    | Хэрэгсэл                                                                        |
| -------- | ------------------------------------------------------------------------------- |
| Frontend | React 19, React Router 7, Vite 8                                                |
| Backend  | Supabase: Row Level Security-тэй Postgres, Auth, Storage, Edge Functions (Deno) |
| Төлбөр   | Botxon gateway (QPay)                                                           |
| Бусад    | QR код зурах `qrcode` сан                                                       |

## Архитектур

![Playgrid архитектур](docs/architecture.svg)

Хөтөч Supabase-тэй зөвхөн нэвтэрсэн хэрэглэгчийн өөрийн session-ээр харилцана. Мөнгөтэй холбоотой бүх үйлдэл Edge Function дотор ажиллана. Botxon түлхүүр, webhook secret, `service_role` түлхүүр зөвхөн тэнд байдаг бөгөөд хөтөч хэзээ ч харахгүй.

## Төлбөр хэрхэн ажилладаг вэ

```
Хөтөч                      Supabase                         Botxon / QPay
   |  create_order (pending)   |                                   |
   |-------------------------->|                                   |
   |  qpay-create-invoice      |  POST /invoices (дүн DB-ээс)      |
   |-------------------------->|---------------------------------->|
   |  QR + банкны холбоос      |                                   |
   |<--------------------------|                                   |
   |     хэрэглэгч банкны аппаараа төлнө                           |
   |                           |  webhook: invoice.paid            |
   |                           |<----------------------------------|
   |                           |  гарын үсэг шалгах, нэхэмжлэлийг  |
   |                           |  Botxon-оос дахин авах, дүн +     |
   |                           |  orderRef тулгах,                 |
   |                           |  confirm_payment -> completed     |
   |  qpay-check-invoice (3 сек тутам, webhook алдагдвал нөөц)     |
   |-------------------------->|                                   |
```

Edge Function-ууд:

| Function              | Үүрэг                                                                                      |
| --------------------- | ------------------------------------------------------------------------------------------ |
| `qpay-create-invoice` | Төлбөр хүлээж буй захиалгад QPay нэхэмжлэл үүсгэнэ                                         |
| `qpay-check-invoice`  | Нөөц polling. Botxon төлөгдсөн гэвэл захиалгыг баталгаажуулна                              |
| `botxon-webhook`      | Botxon-ийн `invoice.paid` дуудлагыг хүлээн авна (гарын үсэг шалгана, JWT-гүй deploy хийнэ) |
| `pay-with-points`     | Оноогоор хөнгөлөгдөөд төлөх дүн 0 болсон захиалгыг баталгаажуулна                          |

## Эхлэх

### Урьдчилсан шаардлага

- Node.js 20 эсвэл түүнээс дээш хувилбар
- [Supabase](https://supabase.com) project
- Botxon бүртгэл: API key (`gw_live_...`) болон webhook secret (`whsec_...`)

### 1. Суулгах

```bash
git clone https://github.com/Munkh-OrgilBatmunkh/Playgrid.git
cd Playgrid
npm install
```

### 2. Орчны хувьсагч

Төслийн үндсэн хавтаст `.env` файл үүсгэнэ. Энд зөвхөн нийтэд ил anon түлхүүр орно.

```env
VITE_SUPABASE_URL=https://<таны-project-ref>.supabase.co
VITE_SUPABASE_ANON_KEY=<таны-anon-public-түлхүүр>
```

`service_role` түлхүүр болон Botxon-ийн түлхүүрийг энэ файлд хэзээ ч бүү бич. `VITE_`-ээр эхэлсэн хувьсагч хөтөч рүү очдог.

### 3. Өгөгдлийн сан

1. Supabase SQL Editor дээр үндсэн схемийг (хүснэгт, view, function, RLS policy) үүсгэнэ. Жагсаалтыг [Өгөгдлийн сангийн объектууд](#өгөгдлийн-сангийн-объектууд) хэсгээс харна уу.
2. `supabase/` хавтас доторх migration-уудыг ажиллуулна:
   - `migration_botxon.sql` нь `orders` хүснэгтэд нэхэмжлэлийн багана нэмнэ
   - `migration_best_seller.sql` нь Best Seller тэмдэг болон `best_seller_ids()` function нэмнэ
3. Storage дээр **public** bucket үүсгэж нэрийг нь `game-images` гэнэ.
4. Өөрийгөө админ болгохын тулд `profiles` хүснэгт дэх өөрийн мөрөнд `is_admin = true` гэж тохируулна.

### 4. Edge Function ба нууц түлхүүрүүд

Серверийн нууц түлхүүрүүд `.env`-д биш, Supabase дээр хадгалагдана. Supabase CLI-г (`npx supabase ...`) ашиглана.

```bash
npx supabase login
npx supabase link --project-ref <таны-project-ref>

npx supabase secrets set \
  BOTXON_GATEWAY_URL=https://botxon.chat \
  BOTXON_GATEWAY_KEY=gw_live_xxx \
  BOTXON_WEBHOOK_SECRET=whsec_xxx

npx supabase functions deploy qpay-create-invoice
npx supabase functions deploy qpay-check-invoice
npx supabase functions deploy pay-with-points
npx supabase functions deploy botxon-webhook --no-verify-jwt
```

Botxon-д дараах webhook хаягийг өгнө:

```
https://<таны-project-ref>.supabase.co/functions/v1/botxon-webhook
```

### 5. Турших, дараа нь хамгаалалтыг хаах

Бага дүнтэй жинхэнэ захиалга (жишээ нь 100₮-ийн туршилтын багц) хийж, захиалга `completed` болж байгааг шалгана. Үүний дараа л `supabase/migration_botxon_lockdown.sql`-ийг ажиллуулна. Энэ нь нэвтэрсэн хэрэглэгч `confirm_payment`-ийг өөрөө дуудахыг хориглодог тул захиалга зөвхөн серверийн function-аар л төлөгдсөн болно.

### 6. Ажиллуулах

```bash
npm run dev
```

## Скриптүүд

| Команд            | Юу хийдэг вэ                              |
| ----------------- | ----------------------------------------- |
| `npm run dev`     | Vite хөгжүүлэлтийн серверийг асаана       |
| `npm run build`   | `dist/` хавтас руу production build хийнэ |
| `npm run preview` | Production build-ийг урьдчилан харна      |
| `npm run lint`    | ESLint ажиллуулна                         |

## Төслийн бүтэц

```
src/
  components/      UI хэсгүүд: TopUpModal, PaymentStep, SpinWheel, GameCard, Navbar, ...
    ui/            Нийтлэг хэсгүүд: Pagination, ConfirmDialog, ImageUpload, States
  context/         AuthContext, ToastContext
  hooks/           useTheme, useDebounce
  lib/             supabase client, түвшин, формат, шалгагч, storage туслах функцууд
  pages/           Home, Login, Profile, Rewards, нууц үг сэргээх
    admin/         Dashboard, Games, GameForm, Promotions, Orders, Users, ProductsManager
supabase/
  functions/       Edge Function-ууд (QPay нэхэмжлэл, шалгалт, webhook, pay-with-points)
  migration_*.sql  Өгөгдлийн сангийн migration-ууд
docs/              Архитектурын диаграм (SVG ба PNG)
public/            Анхны cover болон постер зургууд
```

## Өгөгдлийн сангийн объектууд

Апп таны Supabase project дээр дараах объектуудыг хүлээнэ.

- **Хүснэгт:** `games`, `products`, `categories`, `tags`, `game_tags`, `orders`, `profiles`, `happy_hours`, `coupons`, `user_coupons`, `daily_spins`, `points_log`, `achievements`, `user_achievements`
- **View:** `game_catalog`
- **Function (RPC):** `create_order`, `confirm_payment`, `cancel_order`, `active_happy_hours`, `best_seller_ids`, `save_coupon`, `spin_wheel`, `admin_stats`, `set_user_admin`
- **Storage bucket:** `game-images` (public)

## Асуудал гарвал

| Шинж тэмдэг                                                 | Магадлалтай шалтгаан ба засвар                                                                                                                                                   |
| ----------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| "Failed to send a request to the Edge Function"             | Function `VITE_SUPABASE_URL`-ийн project дээр deploy хийгдээгүй байна. Deploy хийнэ.                                                                                             |
| Алдаа `(код: secret-invalid)` эсвэл `TypeError`-оор төгсвөл | Botxon түлхүүрт энгийн ASCII биш тэмдэгт байна. Ихэнхдээ "o"-ийн оронд ижил харагддаг кирилл "о" орсон байдаг. Түлхүүрийг Botxon-оос шууд copy хийж, secret-ээ дахин тохируулна. |
| Алдаа `(код: botxon-401)`-ээр төгсвөл                       | API түлхүүр буруу. `BOTXON_GATEWAY_KEY`-г хашилтгүйгээр дахин тохируулна.                                                                                                        |
| QR гарч байгаа ч төлбөр илрэхгүй байвал                     | Function-ий log-ийг шалгаж, `migration_botxon.sql` ажилласан эсэхийг нягтална. 3 секундын шалгалт webhook алдагдсан үед нөөц болно.                                              |
| Скан хийсний дараа банкны апп алдаа өгвөл                   | Банк дүн, нэрийг зөв харуулж байвал QR болон нэхэмжлэл зүгээр. Төлбөр орох дансны нэр банкинд бүртгэлтэй нэртэй яг таарч байгаа эсэхийг шалгаж, өөр дансаар төлөөд үзнэ.         |

## Аюулгүй байдал

- Хөтөч зөвхөн Supabase anon түлхүүрийг мэднэ. Төлбөрийн бүх нууц түлхүүр Supabase Edge Function-ий secrets-д хадгалагдана.
- Webhook юу ч хийхээсээ өмнө Botxon-ийн HMAC гарын үсгийг хүсэлтийн raw body дээр шалгана.
- Төлбөр баталгаажуулах бүрд нэхэмжлэлийг Botxon-оос дахин шалгаж, дүн болон `orderRef`-ийг захиалгатай тулгана.
- Оноо болон захиалгыг зөвхөн Row Level Security-ээр хамгаалагдсан өгөгдлийн сангийн function-ууд өөрчилнө.
- Botxon-ий түлхүүр алдагдвал тэр даруй Botxon-той холбогдож хүчингүй болгуулан шинийг авна.

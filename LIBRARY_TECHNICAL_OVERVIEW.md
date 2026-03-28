# django-ecp-auth — Технічний Огляд Бібліотеки

> Детальний технічний документ для розгляду досвідченими розробниками (5–8 років досвіду).
> Мова: Python 3.12+, Django 5.x

---

## 1. Що це і навіщо

`django-ecp-auth` — це кастомний пакет аутентифікації для Django, який замінює класичну логін/пароль схему на аутентифікацію за допомогою **Електронного Цифрового Підпису (ЕЦП)** на базі сертифікатів X.509.

### Проблема, яку вирішує

- Стандартна парольна аутентифікація вразлива до брутфорсу, фішингу, витоку БД.
- В Україні існує стандарт ЕЦП (ДСТУ 4145), який використовує криптографічні сертифікати X.509 для підтвердження особи.
- Жодна готова бібліотека для Django не підтримувала цей процес без зовнішніх API.
- Потрібне рішення: повністю локальна верифікація сертифікату, без виклику сторонніх сервісів.

### Підхід

Бібліотека реалізує **challenge-response аутентифікацію** на основі X.509:
1. Сервер генерує випадковий nonce (challenge).
2. Клієнт підписує nonce своїм приватним ключем із PKCS#12-контейнера.
3. Сервер верифікує підпис публічним ключем із сертифіката.
4. Якщо верифікація пройшла — сесія встановлюється.

---

## 2. Структура пакету

```
src/ecp_auth/
├── __init__.py          # Версія, публічне API
├── apps.py              # Django AppConfig
├── models.py            # Модель UserCertificate
├── backends.py          # Кастомний AuthenticationBackend
├── middleware.py        # ECPSessionMiddleware
├── parsers.py           # Парсинг X.509 / PKCS#12
├── crypto.py            # Криптографічні операції
├── validators.py        # Валідація сертифікатів
├── forms.py             # Django-форми
├── views.py             # CBV: login, challenge, link, logout
├── mixins.py            # ECPLoginViewMixin, ECPRegistrationViewMixin
├── urls.py              # URL-маршрути
├── settings.py          # Конфігурація через ECP_AUTH_* префікс
├── exceptions.py        # Ієрархія кастомних виключень
├── signals.py           # Django signals
├── utils.py             # Допоміжні функції
└── validators.py        # Валідація X.509
```

---

## 3. Технічний стек і залежності

| Бібліотека | Версія | Призначення |
|---|---|---|
| `Django` | >= 5.0 | Веб-фреймворк |
| `cryptography` | >= 42.0 | X.509, PKCS#12, RSA, ECDSA, хешування |
| `pycryptodome` | >= 3.20 | Додаткові криптоалгоритми |
| `asn1crypto` | >= 1.5 | Low-level ASN.1 парсинг структур сертифіката |
| `certvalidator` | >= 0.11 | Валідація ланцюжка сертифікатів (CA chain) |
| Python | >= 3.12 | Мова реалізації |

**Інструменти розробки:**
- `pytest` + `pytest-django` — тести
- `ruff` — лінтер (замінює flake8 + isort + pyupgrade)
- `mypy` — статична типізація
- `pyproject.toml` — стандарт packaging (PEP 517/518)

---

## 4. Модуль `parsers.py` — Парсинг сертифікатів

### Що робить

Конвертує бінарні файли сертифікатів у структуровані Python-об'єкти.

### Ключовий dataclass `CertificateInfo`

```python
@dataclass(frozen=True)
class CertificateInfo:
    subject_dn: str          # Хто є власником (RFC 4514 формат)
    issuer_dn: str           # Хто видав сертифікат
    serial_number: str       # Унікальний номер (hex)
    not_valid_before: datetime
    not_valid_after: datetime
    fingerprint_sha256: str  # SHA-256 від DER-кодування — унікальний ідентифікатор
    common_name: str         # CN — ім'я, часто ПІБ або логін
    organization: str        # O — організація
    email: str               # Email із сертифіката
    key_usage: set[str]      # Набір дозволених операцій (digital_signature тощо)
    extended_key_usage: set[str]
    is_self_signed: bool
    pem_data: str            # PEM для збереження в БД
    der_data: bytes          # DER для підрахунку фінгерпринту
```

`frozen=True` — immutable dataclass, гарантує що після парсингу дані не будуть змінені.

### Підтримувані формати

```python
# PKCS#12 (.p12 / .pfx) — найчастіший формат ЕЦП
private_key, certificate, ca_certs = parse_pkcs12(pkcs12_data, password)

# PEM-сертифікат (-----BEGIN CERTIFICATE-----)
cert = parse_pem_certificate(pem_data)

# DER-сертифікат (бінарний)
cert = parse_der_certificate(der_data)
```

### Як витягується інформація

```python
def extract_certificate_info(certificate: x509.Certificate) -> CertificateInfo:
    # Стандартні атрибути через NameOID константи
    common_name = _extract_name_attribute(certificate.subject, NameOID.COMMON_NAME)
    
    # Fingerprint = SHA-256 від DER-байтів
    der_data = certificate.public_bytes(Encoding.DER)
    fingerprint = hashlib.sha256(der_data).hexdigest()
    
    # KeyUsage extension
    key_usage_ext = certificate.extensions.get_extension_for_class(x509.KeyUsage)
    # ... маппінг флагів у set[str]
```

### Low-level ASN.1 парсинг через `asn1crypto`

```python
def get_asn1_certificate_info(der_data: bytes) -> dict:
    cert = asn1_x509.Certificate.load(der_data)
    tbs = cert["tbs_certificate"]  # TBSCertificate — основне тіло
    return {
        "version": tbs["version"].native,
        "signature_algorithm": tbs["signature"]["algorithm"].native,
        "public_key_bit_size": tbs["subject_public_key_info"].bit_size,
        ...
    }
```

`asn1crypto` дозволяє отримати доступ до нестандартних розширень сертифіката, яких немає в `cryptography`.

---

## 5. Модуль `crypto.py` — Криптографія

### Challenge-Response протокол

#### Крок 1: Генерація challenge

```python
@dataclass(frozen=True)
class Challenge:
    nonce: str        # hex-рядок для передачі на клієнт
    nonce_bytes: bytes # raw bytes для верифікації підпису
    created_at: float  # Unix timestamp
    timeout: int       # секунди до expiry

def generate_challenge() -> Challenge:
    nonce_bytes = secrets.token_bytes(32)  # 256 біт, криптографічно безпечний
    return Challenge(nonce=nonce_bytes.hex(), ...)
```

`secrets.token_bytes` використовується замість `random`, бо він використовує `/dev/urandom` (криптографічно безпечний PRNG).

`Challenge.is_expired` — `@property`, рахує `time.time() - created_at > timeout`.

Серіалізація в сесію: `challenge.to_dict()` → зберігається в `request.session["challenge"]`.

#### Крок 2: Підпис даних (виконується клієнтом / в тестах)

```python
def sign_data(private_key, data: bytes, hash_algorithm="sha256") -> bytes:
    if isinstance(private_key, rsa.RSAPrivateKey):
        return private_key.sign(data, padding.PKCS1v15(), SHA256())
    elif isinstance(private_key, ec.EllipticCurvePrivateKey):
        return private_key.sign(data, ec.ECDSA(SHA256()))
```

Підтримує: **RSA** (PKCS#1 v1.5 padding) та **ECDSA** (Elliptic Curve Digital Signature Algorithm).

#### Крок 3: Верифікація підпису (виконується сервером)

```python
def verify_signature(certificate, signature: bytes, data: bytes) -> bool:
    public_key = certificate.public_key()
    
    if isinstance(public_key, rsa.RSAPublicKey):
        public_key.verify(signature, data, padding.PKCS1v15(), SHA256())
        # Якщо підпис невалідний — піднімає InvalidSignature
    elif isinstance(public_key, ec.EllipticCurvePublicKey):
        public_key.verify(signature, data, ec.ECDSA(SHA256()))
    
    return True  # Якщо дійшли сюди — підпис валідний
```

Публічний ключ береться **із сертифіката** — це ключовий момент безпеки. Ніде не зберігається приватний ключ.

#### Генерація тестового сертифіката

```python
def generate_user_certificate(user_identifier, password) -> tuple[bytes, Certificate]:
    # 1. RSA 2048-bit keypair
    private_key = rsa.generate_private_key(public_exponent=65537, key_size=2048)
    
    # 2. Самопідписаний X.509 сертифікат (строк дії — 1 рік)
    cert_builder = (
        x509.CertificateBuilder()
        .subject_name(x509.Name([NameAttribute(NameOID.COMMON_NAME, user_identifier)]))
        .not_valid_after(datetime.now(utc) + timedelta(days=365))
        .add_extension(x509.KeyUsage(digital_signature=True, ...), critical=True)
        .add_extension(x509.ExtendedKeyUsage([CLIENT_AUTH]), critical=False)
    )
    
    # 3. PKCS#12 контейнер із паролем
    p12 = serialization.pkcs12.serialize_key_and_certificates(
        key=private_key, cert=certificate,
        encryption_algorithm=BestAvailableEncryption(password)
    )
    return p12, certificate
```

Це використовується при реєстрації — якщо у користувача немає ЕЦП, система генерує його сама.

---

## 6. Модуль `validators.py` — Валідація

### Повний пайплайн валідації

```python
def validate_certificate(certificate) -> CertificateInfo:
    # 1. Парсинг і витягнення метаданих
    cert_info = extract_certificate_info(certificate)
    
    # 2. Перевірка строку дії
    validate_expiration(cert_info)
    
    # 3. Перевірка KeyUsage (якщо увімкнено в налаштуваннях)
    if get_require_key_usage():
        validate_key_usage(cert_info)
    
    # 4. Заборона самопідписаних сертифікатів (якщо налаштовано)
    if cert_info.is_self_signed and not get_allow_self_signed():
        raise CertificateValidationError(...)
    
    # 5. Валідація CA ланцюжка (опціонально)
    if get_validate_chain():
        validate_chain(certificate)
    
    return cert_info
```

### Key Usage перевірка

Обов'язковий прапорець для ЕЦП — `digital_signature`:

```python
def validate_key_usage(cert_info):
    if "digital_signature" not in cert_info.key_usage:
        raise CertificateValidationError("Missing 'digitalSignature' key usage")
```

### CA Chain Validation

```python
def validate_chain(certificate):
    # Завантажує всі .pem/.crt файли з директорії ECP_AUTH_TRUSTED_CA_DIR
    trust_roots = [ca_file.read_bytes() for ca_file in ca_dir.glob("*.pem")]
    
    context = ValidationContext(trust_roots=trust_roots, allow_fetching=False)
    validator = CertificateValidator(cert_der, validation_context=context)
    validator.validate_usage({"digital_signature"})
```

`allow_fetching=False` — ніяких зовнішніх запитів. Все локально.

---

## 7. Модуль `backends.py` — Authentication Backend

### Як це вписується в Django

Django підтримує кілька auth backends одночасно через список `AUTHENTICATION_BACKENDS`. При виклику `authenticate()` Django перебирає їх по черзі. Кастомний backend реалізує інтерфейс `BaseBackend`.

```python
class ECPAuthenticationBackend(BaseBackend):
    def authenticate(
        self,
        request,
        certificate: x509.Certificate = None,
        signature: str = None,      # Base64-encoded підпис
        challenge: Challenge = None,
        **kwargs
    ):
        # 1. Валідуємо сертифікат (expiry, key usage)
        cert_info = validate_certificate(certificate)
        
        # 2. Перевіряємо що challenge не протух
        verify_challenge_not_expired(challenge)
        
        # 3. Декодуємо Base64 підпис і верифікуємо
        signature_bytes = decode_signature_b64(signature)
        verify_signature(certificate, signature_bytes, challenge.nonce_bytes)
        
        # 4. Шукаємо юзера по fingerprint сертифіката
        user = self._get_user_by_certificate(cert_info.fingerprint_sha256)
        
        return user if user and user.is_active else None
```

### Lookup по fingerprint

```python
def _get_user_by_certificate(self, fingerprint: str):
    user_cert = UserCertificate.objects.select_related("user").get(
        fingerprint_sha256=fingerprint,
        is_active=True,
    )
    return user_cert.user
```

`select_related("user")` — JOIN запит, щоб не робити додатковий SELECT для юзера. Fingerprint проіндексований у БД через `db_index=True`.

---

## 8. Модуль `models.py` — UserCertificate

### Схема

```python
class UserCertificate(models.Model):
    user = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=CASCADE)
    fingerprint_sha256 = models.CharField(max_length=64, unique=True, db_index=True)
    subject_dn = models.CharField(max_length=1024)  # RFC 4514
    issuer_dn = models.CharField(max_length=1024)
    serial_number = models.CharField(max_length=256)
    common_name = models.CharField(max_length=256)
    not_valid_before = models.DateTimeField()
    not_valid_after = models.DateTimeField()
    certificate_pem = models.TextField()  # Повний PEM для переверифікації
    is_active = models.BooleanField(default=True, db_index=True)
```

### Ключові рішення

- `fingerprint_sha256` — **primary lookup key** для аутентифікації. Унікальний індекс забезпечує O(1) пошук.
- `certificate_pem` зберігається для можливої переверифікації або аудиту без доступу до файлу.
- `is_active` дозволяє "відкликати" сертифікат без видалення запису (soft delete).
- `settings.AUTH_USER_MODEL` — підтримує кастомну модель юзера через swappable model.
- Compound index `(user, is_active)` — для запитів "всі активні сертифікати цього юзера".

### Properties

```python
@property
def is_expired(self) -> bool:
    return timezone.now() > self.not_valid_after

@property
def is_not_yet_valid(self) -> bool:
    return timezone.now() < self.not_valid_before
```

---

## 9. Модуль `middleware.py` — ECPSessionMiddleware

### Що робить при кожному запиті

```python
class ECPSessionMiddleware:
    def __call__(self, request):
        self._attach_ecp_info(request)       # До передачі в view
        self._cleanup_expired_challenges(request)  # До передачі в view
        response = self.get_response(request)
        return response
```

### `_attach_ecp_info`

Додає до об'єкту `request` два атрибути:
- `request.ecp_authenticated: bool` — чи увійшов через ЕЦП
- `request.ecp_certificate_cn: str | None` — Common Name із сертифіката

```python
cert_fingerprint = get_from_session(request, "certificate_fingerprint")
if cert_fingerprint and request.user.is_authenticated:
    request.ecp_authenticated = True
    request.ecp_certificate_cn = get_from_session(request, "certificate_cn")
```

### `_cleanup_expired_challenges`

При кожному запиті перевіряє чи не протух challenge у сесії:

```python
challenge_data = get_from_session(request, "challenge")
challenge = Challenge.from_dict(challenge_data)
if challenge.is_expired:
    remove_from_session(request, "challenge")  # Видаляємо сміття з сесії
```

Якщо дані в сесії пошкоджені (помилка десеріалізації) — також видаляємо.

---

## 10. Модуль `mixins.py` — Інтеграційні Mixins

Мета: дати розробникам зручний спосіб додати ЕЦП до **існуючих** view-ів, не переписуючи їх.

### `ECPLoginViewMixin`

```python
class ECPLoginViewMixin:
    form_class = ECPLoginForm  # Перезаписує form_class батьківського LoginView

    def form_valid(self, form):
        response = super().form_valid(form)  # Батьківський LoginView обробляє вхід
        
        # Якщо вхід через ЕЦП — зберігаємо fingerprint у сесію
        if hasattr(self.request, "ecp_login_params"):
            params = self.request.ecp_login_params
            self.request.session["certificate_fingerprint"] = params["login_fingerprint"]
            self.request.session["certificate_cn"] = params["certificate_cn"]
        
        return response
```

Використання в проекті:

```python
# У вашому Django проекті
class LoginView(ECPLoginViewMixin, AuthLoginView):
    template_name = "auth/login.html"
    success_url = reverse_lazy("dashboard")
```

### `ECPRegistrationViewMixin`

```python
class ECPRegistrationViewMixin:
    def form_valid(self, form):
        response = super().form_valid(form)  # Створюємо юзера
        user = self.object  # Щойно створений юзер (з CreateView)
        
        if form.cleaned_data.get("generate_ecp"):
            # Генеруємо RSA keypair + сертифікат + PKCS#12
            p12_bytes, certificate = generate_user_certificate(
                user_identifier=user.username,
                password=form.cleaned_data["ecp_password"]
            )
            
            # Валідуємо і зберігаємо сертифікат у БД
            cert_info = validate_certificate(certificate)
            UserCertificate.objects.create(user=user, ...)
            
            # Зберігаємо p12 в сесію для завантаження
            self.request.session["ecp_download_p12"] = p12_bytes.hex()
            return redirect("ecp_auth:download_cert_page")
```

Зверніть увагу: `p12_bytes.hex()` — конвертація bytes у hex-рядок, бо Django-сесія зберігає JSON (не bytes напряму).

---

## 11. Модуль `settings.py` — Конфігурація

### Паттерн конфігурації

Всі налаштування з префіксом `ECP_AUTH_` читаються через `getattr`:

```python
def get_setting(name: str, default=None):
    return getattr(settings, f"ECP_AUTH_{name}", default)
```

### Доступні налаштування

| Ключ у Django settings | За замовчуванням | Опис |
|---|---|---|
| `ECP_AUTH_CHALLENGE_TIMEOUT` | `300` | Строк дії nonce в секундах |
| `ECP_AUTH_CHALLENGE_LENGTH` | `32` | Довжина nonce в байтах (256 біт) |
| `ECP_AUTH_REQUIRE_KEY_USAGE` | `True` | Вимагати `digitalSignature` в Key Usage |
| `ECP_AUTH_VALIDATE_CHAIN` | `False` | Валідувати CA-ланцюжок |
| `ECP_AUTH_TRUSTED_CA_DIR` | `""` | Шлях до директорії з кореневими CA |
| `ECP_AUTH_ALLOW_SELF_SIGNED` | `True` | Дозволяти самопідписані (для dev) |
| `ECP_AUTH_LOGIN_REDIRECT_URL` | `"/"` | Редирект після входу |
| `ECP_AUTH_SESSION_KEY_PREFIX` | `"ecp_auth_"` | Префікс ключів сесії |

---

## 12. Модуль `exceptions.py` — Ієрархія виключень

```
ECPAuthError                     # Base (всі помилки бібліотеки)
├── CertificateParsingError      # Неможливо розпарсити файл (невірний формат / пароль)
├── CertificateValidationError   # Сертифікат не пройшов валідацію
│   ├── CertificateExpiredError  # Прострочений або ще не діючий
│   └── CertificateRevokedError  # Відкликаний сертифікат
├── SignatureVerificationError   # Підпис не збігається
├── ChallengeError               # Проблема з challenge
│   └── ChallengeExpiredError    # Challenge протух
├── UnsupportedAlgorithmError    # Непідтримуваний алгоритм
└── AuthenticationFailedError    # Загальна помилка аутентифікації
```

**Чому це важливо:** У `backend.py` поширюється єдиний `except ECPAuthError` замість перехоплення кожного підтипу окремо. При цьому логується `exc.message` — кастомне, читабельне повідомлення.

---

## 13. Модуль `urls.py` — Маршрути

```python
app_name = "ecp_auth"  # Namespace для reverse()

urlpatterns = [
    path("login/",               ECPLoginView.as_view(),           name="login"),
    path("link/",                ECPLinkView.as_view(),            name="link"),
    path("logout/",              ECPLogoutView.as_view(),          name="logout"),
    path("challenge/",           ECPChallengeView.as_view(),       name="challenge"),
    path("download-cert-page/",  ECPDownloadCertPageView.as_view(),name="download_cert_page"),
    path("download-cert-file/",  ECPDownloadCertFileView.as_view(),name="download_cert_file"),
]
```

Підключення в host-проекті:

```python
# urls.py проекту
path("ecp/", include("ecp_auth.urls")),
```

Фінальні URL: `POST /ecp/challenge/`, `POST /ecp/login/`, `GET /ecp/logout/` тощо.

---

## 14. Упакування як pip-пакет

### `pyproject.toml`

Використовує стандарт **PEP 517/518** з `setuptools` як build-backend:

```toml
[build-system]
requires = ["setuptools>=68.0", "wheel"]
build-backend = "setuptools.build_meta"

[project]
name = "django-ecp-auth"
requires-python = ">=3.12"
dependencies = [
    "Django>=5.0",
    "cryptography>=42.0",
    "asn1crypto>=1.5",
    "certvalidator>=0.11",
]
```

Версія підтягується динамічно з `ecp_auth.__version__`:

```toml
[tool.setuptools.dynamic]
version = {attr = "ecp_auth.__version__"}
```

### Збірка і встановлення

```bash
# Збірка .whl файлу
python -m build

# Встановлення в проект
pip install dist/django_ecp_auth-x.y.z-py3-none-any.whl
```

---

## 15. Повний flow аутентифікації (крок за кроком)

```
Клієнт                               Сервер (Django)
  │                                       │
  │── GET /ecp/login/ ──────────────────>│
  │                                       │  ECPLoginView віддає форму
  │<─── HTML (форма завантаження .p12) ───│
  │                                       │
  │── POST /ecp/challenge/ ────────────>│
  │                                       │  generate_challenge() → 256-bit nonce
  │                                       │  Зберігає в session["challenge"]
  │<─── JSON {nonce: "a1b2c3..."} ─────│
  │                                       │
  │  (клієнт підписує nonce своїм        │
  │   приватним ключем із .p12)          │
  │                                       │
  │── POST /ecp/login/ ────────────────>│
  │   {certificate: <PEM>, signature: <B64>}
  │                                       │  parse_pkcs12() або parse_pem_certificate()
  │                                       │  validate_certificate() → перевірка expiry, key usage
  │                                       │  verify_challenge_not_expired()
  │                                       │  decode_signature_b64()
  │                                       │  verify_signature() → RSA або ECDSA верифікація
  │                                       │  UserCertificate.objects.get(fingerprint=...)
  │                                       │  login(request, user)
  │                                       │  session["certificate_fingerprint"] = ...
  │<─── 302 Redirect /dashboard/ ──────│
```

---

## 16. Безпека: що і як захищено

| Загроза | Захист |
|---|---|
| Brute-force паролю | Паролів немає — аутентифікація через crypto |
| Replay-атака (повтор підпису) | Challenge із timeout (300с за замовч.), одноразовий nonce |
| Підробка сертифіката | Верифікація підпису публічним ключем із сертифіката |
| Прострочений сертифікат | `validate_expiration()` перевіряє `not_valid_before/after` |
| Неправильне Key Usage | `validate_key_usage()` перевіряє `digitalSignature` flag |
| Нетруднований CA | (Опціонально) `validate_chain()` через `certvalidator` |
| Витік приватного ключа | Приватний ключ **ніколи не зберігається** на сервері |
| XSS/CSRF | Стандартний Django CSRF middleware + session-based auth |

---

## 17. Діаграма залежностей між модулями

```
views.py / mixins.py
    │
    ├── forms.py          (Django Form валідація і обробка файлу)
    ├── backends.py       (ECPAuthenticationBackend)
    │       ├── validators.py ──── parsers.py ───── crypto.py
    │       └── models.py         exceptions.py     settings.py
    │
    └── middleware.py     (ECPSessionMiddleware)
            └── utils.py  (get/remove from session)
```

---

## 18. Приклад інтеграції в проект (мінімальний)

```python
# settings.py
INSTALLED_APPS = ['ecp_auth', ...]

AUTHENTICATION_BACKENDS = [
    'ecp_auth.backends.ECPAuthenticationBackend',
    'django.contrib.auth.backends.ModelBackend',
]

MIDDLEWARE = [
    ...,
    'ecp_auth.middleware.ECPSessionMiddleware',
]

ECP_AUTH_ALLOW_SELF_SIGNED = True   # для розробки
ECP_AUTH_CHALLENGE_TIMEOUT = 300

# urls.py
urlpatterns = [
    path("ecp/", include("ecp_auth.urls")),
    ...
]

# views.py у вашому проекті
from django.contrib.auth.views import LoginView
from ecp_auth.mixins import ECPLoginViewMixin

class MyLoginView(ECPLoginViewMixin, LoginView):
    template_name = "auth/login.html"
    success_url = "/dashboard/"
```

```bash
# Міграції
python manage.py migrate ecp_auth
```

Після цього в БД з'явиться таблиця `ecp_auth_usercertificate`.

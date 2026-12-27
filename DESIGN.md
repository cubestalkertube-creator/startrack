# Интерфейс Startrack

## Орбита

Графитовые панели и сиреневый акцент используются в новых профилях. Настройка темы
сохраняет приоритет при обновлении. На входе иллюстрация занимает фон, а в переписке
цветные акценты отмечают выбор беседы, непрочитанные сообщения и основные действия.

| Роль | Токен | Цвет |
| --- | --- | --- |
| Боковая панель | `--base` | `#151721` |
| Переписка | `--chat` | `#1b1d29` |
| Поля и карточки | `--card` | `#252836` |
| Основной текст | `--text` | `#dee0ec` |
| Вторичный текст | `--muted` | `#a5aac1` |
| Основная кнопка | `--accent` | `#6956dc` |
| Ссылки и фокус | `--brand-ink` | `#b4a6ff` |

Базовые стили находятся в `client/src/style.css`. Цвета, поля входа, список диалогов и
общие элементы описаны в `interface.css`, раскладка отдельных разделов — в `*-layout.css`.
Интерфейс использует локальный Inter Variable с кириллицей и значки Lucide.
[Лицензии компонентов](client/public/assets/interface-licenses.txt) входят в сборку.

На экранах шириной до 760 пикселей список и переписка открываются по очереди.
Та же схема действует в альбомной ориентации до 1000 × 520. Панель ввода учитывает
высоту оставшейся области чата при открытой клавиатуре, звонке или совместном просмотре.
В тесном окне вложения отображаются в одну строку с именем и кнопкой удаления.
На сенсорных устройствах действия с сообщением доступны через «…» без наведения курсора.

### Иллюстрация экрана входа

Файл [orbit.webp](client/src/assets/orbit.webp) создан для Startrack с помощью
OpenAI ImageGen во встроенном инструменте `imagegen` и сохранён в WebP.

<details>
<summary>Исходный запрос к модели</summary>

Use case: stylized-concept. Produce a single finished high-end game background illustration, landscape 16:9 widescreen, entirely wordless. Original art for the Startrack gaming chat login. A quiet alpine valley on a distant planet at blue hour. In the right third a solitary tiny traveler with a glowing amber backpack stands on the lip of a dark cliff, looking across tiered deep-blue mountains, misty valley with a gleaming meandering river, and tiny warm pinpricks of settlement lights. A huge luminous lavender crescent planet with delicate tilted orbital rings hangs in the starry indigo sky, centered at x=73%, y=34%. A few long fine shooting stars. Wispy bands of luminous lilac clouds tinged with peach at the horizon, silhouetted conifer trees framing the foreground edges. Art direction: beautiful hand-painted cinematic indie game key art, graphic silhouettes, bold clean shapes, selective brush detail, atmospheric perspective, delicate paper grain, premium crisp full bleed composition. Palette midnight ink, periwinkle, soft violet and a ribbon of warm apricot. Place the visual story entirely in the right 58 percent. Keep left 42 percent as a continuous natural extension, a quieter, much darker, sparsely starred midnight sky and shadowy slopes, since a real login form will overlay it later. No text, no lettering, no logo, no UI, no panels, no watermark, no borders or decorative frame.

</details>

## Вайс-Сити

Тема переносит вечернюю набережную Vice City в интерфейс мессенджера. [Обложка GTA VI и открытка Vice City](https://www.rockstargames.com/VI/media/artwork-wallpapers) задали розово-персиковый свет и силуэты пальм. [Галерея Rockstar](https://www.rockstargames.com/VI/launch-gallery) задала переход от солнечного побережья к холодным огням города. Иллюстрация `vice-city.webp` создана для Startrack.

### Цвет и слои

| Роль | Токены Вайс-Сити |
| --- | --- |
| Фон, чат, настройки | `--base` #1b1328, `--chat` #24182f, `--ub` #2b1b37 |
| Поля, карточки, меню | `--deep` #130e20, `--card` #382442, `--card-hi` #482c50, `--pop` #2b1c37 |
| Текст | `--head` #fff5ed, `--text` #faeaf4, `--muted` #dfbed9, `--faint` #c3a5c0 |
| Фокус и навигация | `--vice-peach` #ffc18a, `--vice-pink` #ff9fc8, `--vice-horizon` для полосы под шапкой |
| Основное действие | `--vice-action` и `--vice-action-hi`, белый текст |
| Ссылки и прочтение | `--vice-lagoon` #8ce7df |

На входе иллюстрация видна целиком по высоте, в чате её яркость снижает `--vice-scrim`. Иллюстрация статична. В настройках сохраняется действующая сетка тем, а карточка «Вайс-Сити» показывает превью и название. Тема наследует общую типографику и раскладку Startrack. При включённом уменьшении движения карточки тем сохраняют подсветку при наведении и фокусе без смещения.

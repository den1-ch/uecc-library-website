# catalog-import — Фаза 1 (підготовка даних для Library Manager)

Згенеровано `python3 scripts/catalog_import.py` зі старого `data/catalog.json`. Скрипт можна запускати повторно.

| Файл | Призначення |
|---|---|
| `books_import.csv` | 2315 рядків, **нічого не злито**: `public_code` (B-00001…), `title`, `author`, `series`, `volume`, `legacy_*`, `duplicate_group`, `flags` |
| `import_report.csv` | список для ручної перевірки; колонку `decision` заповнює бібліотекар |
| `V4__catalog_enrichment.sql` | міграція SQLite для Library Manager (скопіювати в `library/src/main/resources/db/migration/`) |

## Що знайдено

| Проблема (`issue`) | К-сть | Що робити |
|---|---|---|
| `possible_duplicate` | 179 записів у 87 групах | `decision`: **copy** (дві копії) або **volume** (різні томи) |
| `possibly_glued_words` | 228 | назва і підзаголовок злиплись («Мальви**О**рда»), або автор у назві («… - упорядІсторія…») → виправити |
| `volume_without_series` | 43 | є «кн.N», але без назви серії → за потреби вписати серію |
| `empty_title` | 28 | дописати назву або видалити запис |
| `author_is_filename` | 6 | в полі автора стоїть ім'я файлу `.docx` → виправити |
| `author_latin_only` | 136 | зазвичай англійські книги, лише переглянути |

Серії розібрано автоматично: `(Ринсвінд кн.1) Колір магії` → `series=Ринсвінд`, `volume=1`, `title=Колір магії`.

## Далі
1. Пройти `import_report.csv` і заповнити `decision`.
2. Додати V4 у Library Manager та написати імпортер `books_import.csv` → SQLite (код у репозиторії `library/`).

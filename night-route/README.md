# Ночной маршрут

Бесконечный раннер по трём полосам ночного города. Обычная монета даёт одно очко, бирюзовая — три. С дистанцией растёт скорость. Рекорд сохраняется на устройстве.

| Свайп | Действие |
| --- | --- |
| Влево или вправо | Перейти на соседнюю полосу |
| Вверх | Перепрыгнуть низкий барьер |
| Вниз | Проскользнуть под воротами |

Высокие блоки нужно обходить сбоку. В браузере работают клавиши со стрелками. Escape ставит забег на паузу и возобновляет его.

## Android

Игра работает офлайн на Android 8.0 и новее с обновлённым Android System WebView. Установочный APK доступен в [GitHub Releases](https://github.com/hakyonokiki/random_stuff/releases/tag/night-route-v1.0.0).

Для сборки нужны JDK 17 или 21, Android SDK 35 и Build Tools 35.0.0. Из корня репозитория запустите существующий Gradle Wrapper:

```sh
./limit-pulse/gradlew -p night-route :app:assembleDebug
```

Для установки отладочной сборки используйте `night-route/app/build/outputs/apk/debug/app-debug.apk`. Задача `:app:assembleRelease` собирает неподписанный APK в `night-route/app/build/outputs/apk/release/`. Для публикации подпишите его тем же ключом, которым подписана предыдущая версия.

## Браузер

Запустите локальный сервер из корня репозитория. Откройте [localhost:4173](http://localhost:4173).

```sh
python3 -m http.server 4173 --directory night-route/app/src/main/assets
```

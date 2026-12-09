# Промпты для Hyper3D Rodin — комната вахтового общежития

Rodin лучше понимает английский, поэтому промпты на английском. Перевод под каждым.

## Вариант 1. Image to 3D (по картинке)

1. Вкладка **3D** → **Image to 3D**, нажать «+», загрузить `vahta-room.png`.
2. Внизу: **Gen-2.5**, качество **High**.
3. Если есть поле для текста (Text to Image/3D или подсказка к изображению), вставить промпт из варианта 2.
4. **GENERATE**.

## Вариант 2. Text to 3D (без картинки)

Комната целиком, диорама в разрезе:

```
Isometric cutaway diorama of a miners' shift camp dormitory room, two walls and a floor, no ceiling. Two black metal bunk beds with white pillows, grey-blue and olive green wool blankets, steel ladder at the foot of each bunk. A small wooden nightstand between the bunks with a yellow mining hard hat on top. Three grey steel lockers along the left wall, an orange high-visibility safety vest with reflective stripes hanging on a locker. Window on the back wall with a view of green mountains. Warm wooden plank floor, brown rug with a thin yellow border, a simple wooden table with a thermos and a mug, a small stool, a pair of work boots. Clean, tidy, realistic proportions, soft daylight, stylized low-poly game asset, PBR textures, single object on white background.
```

*Перевод:* изометрическая диорама в разрезе — комната вахтового общежития горняков: две стены и пол, без потолка. Две чёрные металлические двухъярусные койки, белые подушки, серо-синее и оливковое одеяла, лесенки. Между койками тумбочка с жёлтой каской. Три серых шкафчика, на одном висит оранжевый сигнальный жилет. Окно с видом на зелёные горы. Деревянный пол, коврик с жёлтой каймой, стол с термосом и кружкой, табурет, рабочие ботинки. Аккуратно, реалистичные пропорции, мягкий дневной свет, стилизованный low-poly ассет, PBR-текстуры, белый фон.

## Вариант 3. Одна койка крупным планом

Одиночный предмет генерируется чище и детальнее, чем целая комната. Если комната получится «каши», сделайте койку отдельно:

```
Black metal bunk bed from a mining shift camp dormitory, two tiers, white mattresses and pillows, neatly folded grey-blue wool blanket on each tier, white sheet fold, steel ladder at the foot, safety rail on the top tier, a yellow mining hard hat hanging on the top post. Clean industrial design, realistic proportions, PBR materials, single object, white background.
```

*Перевод:* чёрная металлическая двухъярусная койка из вахтового общежития горняков, белые матрасы и подушки, аккуратно заправленные серо-синие одеяла, лесенка, ограждение верхнего яруса, на стойке висит жёлтая каска. Промышленный дизайн, реалистичные пропорции, PBR-материалы, один объект, белый фон.

## Для вау-эффекта на защите

- Экспортируйте модель в **GLB** и вставьте в концепцию или в экран «Шахматка» через `<model-viewer>`: комната вращается мышью, клик по койке показывает, кто на ней живёт.
- Цвета одеял можно связать со статусом места: свободно — бирюзовый «Норма» `#00948D`, занято — серый, на ремонте — красный «Авария» `#E22D00`. Это фирменные сигнальные цвета, бренд не нарушается.
- Каска фирменного жёлтого `#FCB018` и оранжевый жилет `#FF760D` — акценты из палитры «Альянс Алтын», их стоит сохранить.

package org.tripledash.game;

import android.content.Context;
import android.content.SharedPreferences;
import android.graphics.Canvas;
import android.graphics.Color;
import android.graphics.LinearGradient;
import android.graphics.Paint;
import android.graphics.Path;
import android.graphics.RectF;
import android.graphics.Shader;
import android.util.TypedValue;
import android.view.MotionEvent;
import android.view.SurfaceHolder;
import android.view.SurfaceView;

import java.util.ArrayList;
import java.util.List;
import java.util.Random;

/**
 * Игровое поле Triple Dash: бесконечный бег по трём линиям в стиле Subway Surfers.
 * Управление: свайп влево/вправо — смена линии, вверх — прыжок, вниз — подкат.
 */
public class GameView extends SurfaceView implements SurfaceHolder.Callback, Runnable {

    // ---------- Состояния игры ----------
    static final int ST_MENU = 0;
    static final int ST_PLAYING = 1;
    static final int ST_DEAD = 2;

    // Типы препятствий
    static final int OB_LOW = 0;   // барьер у земли — перепрыгнуть
    static final int OB_HIGH = 1;  // навес сверху — пригнуться
    static final int OB_FULL = 2;  // стена — только сменить линию

    private static final float GRAVITY = 5200f;      // px/s^2
    private static final float JUMP_VELOCITY = -1750f;
    private static final float SLIDE_TIME = 0.65f;
    private static final float LANE_SWITCH_TIME = 0.14f;

    private Thread thread;
    private volatile boolean running;
    private final Random rnd = new Random();

    int state = ST_MENU;
    long score;
    long bestScore;
    private final SharedPreferences prefs;

    // Мир
    float worldZ = 0f;          // сколько «метров» пробежали
    float speed = 9f;           // текущая скорость, м/с
    float laneFloat = 1f;       // плавная позиция по линиям (0..2)
    int lane = 1;               // целевая линия
    float playerY = 0f;         // высота над землёй (px, вверх положительное)
    float playerVy = 0f;
    boolean sliding = false;
    float slideTimer = 0f;
    boolean grounded = true;
    float runPhase = 0f;        // фаза анимации бега

    final List<Obstacle> obstacles = new ArrayList<>();
    final List<Coin> coins = new ArrayList<>();
    final List<Particle> particles = new ArrayList<>();
    private float nextSpawnZ = 18f;

    private float shakeTime = 0f;

    // Геометрия
    private float w, h, horizonY, groundBottomY, cx;
    private final float[] laneScreenX = new float[3];

    // Краски
    private final Paint paint = new Paint(Paint.ANTI_ALIAS_FLAG);
    private final Paint textPaint = new Paint(Paint.ANTI_ALIAS_FLAG);
    private final Paint smallText = new Paint(Paint.ANTI_ALIAS_FLAG);

    private float dp(float v) {
        return TypedValue.applyDimension(TypedValue.COMPLEX_UNIT_DIP, v, getResources().getDisplayMetrics());
    }

    public GameView(Context context) {
        super(context);
        getHolder().addCallback(this);
        prefs = context.getSharedPreferences("tripledash", Context.MODE_PRIVATE);
        bestScore = prefs.getLong("best", 0);
        textPaint.setTextAlign(Paint.Align.CENTER);
        textPaint.setColor(Color.WHITE);
        textPaint.setFakeBoldText(true);
        smallText.setTextAlign(Paint.Align.CENTER);
        smallText.setColor(Color.argb(200, 255, 255, 255));
        setFocusable(true);
    }

    // ---------- Жизненный цикл ----------

    @Override
    public void surfaceCreated(SurfaceHolder holder) {
        measureGeometry(getWidth(), getHeight());
        startThread();
    }

    @Override
    public void surfaceChanged(SurfaceHolder holder, int format, int width, int height) {
        measureGeometry(width, height);
    }

    @Override
    public void surfaceDestroyed(SurfaceHolder holder) {
        stopThread();
    }

    private void measureGeometry(int width, int height) {
        if (width <= 0 || height <= 0) return;
        w = width;
        h = height;
        horizonY = h * 0.34f;
        groundBottomY = h * 0.95f;
        cx = w / 2f;
        float spreadNear = Math.min(w * 0.36f, dp(170f));
        for (int i = 0; i < 3; i++) {
            laneScreenX[i] = cx + (i - 1) * spreadNear;
        }
    }

    private void startThread() {
        if (running) return;
        running = true;
        thread = new Thread(this, "GameLoop");
        thread.start();
    }

    private void stopThread() {
        running = false;
        try {
            if (thread != null) thread.join();
        } catch (InterruptedException ignored) {
        }
    }

    @Override
    public void run() {
        long last = System.nanoTime();
        while (running) {
            long now = System.nanoTime();
            float dt = Math.min((now - last) / 1_000_000_000f, 0.05f);
            last = now;

            update(dt);

            Canvas canvas = null;
            try {
                canvas = getHolder().lockCanvas();
                if (canvas != null) {
                    synchronized (getHolder()) {
                        draw(canvas);
                    }
                }
            } finally {
                if (canvas != null) {
                    getHolder().unlockCanvasAndPost(canvas);
                }
            }

            try {
                Thread.sleep(6);
            } catch (InterruptedException ignored) {
            }
        }
    }

    // ---------- Ввод ----------

    private float touchX, touchY;
    private long touchTime;

    @Override
    public boolean onTouchEvent(MotionEvent e) {
        switch (e.getActionMasked()) {
            case MotionEvent.ACTION_DOWN:
                touchX = e.getX();
                touchY = e.getY();
                touchTime = System.currentTimeMillis();
                return true;

            case MotionEvent.ACTION_UP:
                if (state == ST_MENU || state == ST_DEAD) {
                    if (System.currentTimeMillis() - touchTime < 300) {
                        startGame();
                    }
                    return true;
                }
                float dx = e.getX() - touchX;
                float dy = e.getY() - touchY;
                float threshold = dp(28f);
                if (Math.abs(dx) > Math.abs(dy)) {
                    if (dx > threshold) moveLane(1);
                    else if (dx < -threshold) moveLane(-1);
                } else {
                    if (dy < -threshold) jump();
                    else if (dy > threshold) startSlide();
                }
                return true;
        }
        return super.onTouchEvent(e);
    }

    void moveLane(int dir) {
        int target = lane + dir;
        if (target < 0) target = 0;
        if (target > 2) target = 2;
        lane = target;
    }

    void jump() {
        if (grounded) {
            playerVy = JUMP_VELOCITY;
            grounded = false;
            sliding = false;
        }
    }

    void startSlide() {
        if (!grounded && playerVy < 0f) {
            // в воздухе на подъёме — резкое падение вниз («нырок»)
            playerVy = 2600f;
        }
        sliding = true;
        slideTimer = SLIDE_TIME;
    }

    void startGame() {
        state = ST_PLAYING;
        score = 0;
        worldZ = 0;
        speed = 9f;
        lane = 1;
        laneFloat = 1f;
        playerY = 0;
        playerVy = 0;
        grounded = true;
        sliding = false;
        obstacles.clear();
        coins.clear();
        particles.clear();
        nextSpawnZ = 18f;
    }

    private void die() {
        state = ST_DEAD;
        shakeTime = 0.4f;
        if (score > bestScore) {
            bestScore = score;
            prefs.edit().putLong("best", bestScore).apply();
        }
    }

    /** Вызывается при уходе на паузу: текущий забег засчитывается, но без тряски экрана. */
    void dieQuietly() {
        die();
        shakeTime = 0f;
    }

    // ---------- Обновление ----------

    private static final float FAR = 42f; // глубина прорисовки, «метры»

    void update(float dt) {
        // частицы живут всегда
        for (int i = particles.size() - 1; i >= 0; i--) {
            Particle p = particles.get(i);
            p.life -= dt;
            p.x += p.vx * dt;
            p.y += p.vy * dt;
            p.vy += 1800f * dt;
            if (p.life <= 0) particles.remove(i);
        }
        if (shakeTime > 0) shakeTime -= dt;

        if (state != ST_PLAYING) {
            runPhase += dt * 6f;
            return;
        }

        // Прогресс и сложность
        speed = Math.min(20f, 9f + worldZ * 0.012f);
        float dz = speed * dt;
        worldZ += dz;
        score = (long) (worldZ * 10f);

        // объекты движутся к игроку
        for (Obstacle o : obstacles) o.z -= dz;
        for (Coin c : coins) c.z -= dz;

        // Плавная смена линии
        float diff = lane - laneFloat;
        float step = dt / LANE_SWITCH_TIME;
        if (Math.abs(diff) <= step) laneFloat = lane;
        else laneFloat += Math.signum(diff) * step;

        // Прыжок / гравитация (playerY — высота ног над землёй в px)
        if (!grounded) {
            playerVy += GRAVITY * dt;      // скорость вниз растёт
            playerY -= playerVy * dt;      // vy отрицательный при прыжке -> ноги поднимаются
            if (playerY <= 0f) {
                playerY = 0f;
                playerVy = 0f;
                grounded = true;
            }
        }
        if (sliding) {
            slideTimer -= dt;
            if (slideTimer <= 0) sliding = false;
        }
        runPhase += dt * (speed * 0.9f);

        // Генерация рядов (координаты объектов — относительно игрока)
        while (nextSpawnZ < FAR) {
            spawnRow(nextSpawnZ);
            nextSpawnZ += Math.max(7f, 12f - speed * 0.18f);
        }

        // Низкая высота прыжка над барьером (в px по ногам)
        float feetClear = dp(26f);

        // Столкновения: объекты в узком окне у ног игрока (-0.7 .. 0.7)
        for (Obstacle o : obstacles) {
            if (!o.passed && o.z < 0.7f && o.z > -0.7f && laneHit(o.lane)) {
                boolean safe;
                if (o.type == OB_LOW) {
                    safe = playerY > feetClear; // перепрыгнутый барьер
                } else if (o.type == OB_HIGH) {
                    safe = sliding && grounded; // подкат на земле
                } else {
                    safe = false;               // стена — только сменить линию
                }
                if (!safe) {
                    die();
                    return;
                }
            }
            if (o.z <= -0.7f) o.passed = true;
        }

        for (int i = coins.size() - 1; i >= 0; i--) {
            Coin c = coins.get(i);
            if (c.z < 0.6f && c.z > -0.6f && !c.taken && laneHit(c.lane)) {
                // центр монеты в пикселях над землёй; игрок «покрывает»
                // её, если его вертикальный отрезок [ноги, голова] пересекает монету
                float coinCenterUp = coinHeightPx(c);
                float bodyH = sliding ? dp(30f) : dp(76f);
                float feet = playerY;
                if (coinCenterUp >= feet - dp(16f) && coinCenterUp <= feet + bodyH + dp(16f)) {
                    c.taken = true;
                    score += 50;
                    burst(c);
                }
            }
            if (c.z < -1.5f) coins.remove(i);
        }

        for (int i = obstacles.size() - 1; i >= 0; i--) {
            if (obstacles.get(i).z < -1.5f) obstacles.remove(i);
        }
    }

    private boolean laneHit(int objLane) {
        return Math.abs(laneFloat - objLane) < 0.45f;
    }

    private void burst(Coin c) {
        float sx = laneScreenXAt(c.lane, c.z);
        float sy = screenY(c.z, coinHeightPx(c));
        for (int i = 0; i < 8; i++) {
            double a = rnd.nextDouble() * Math.PI * 2;
            float sp = dp(60f + rnd.nextFloat() * 140f);
            particles.add(new Particle(sx, sy, (float) Math.cos(a) * sp,
                    (float) Math.sin(a) * sp - dp(80f), 0.4f + rnd.nextFloat() * 0.2f));
        }
    }

    private void spawnRow(float z) {
        int freeLane = rnd.nextInt(3);
        boolean placeObstacle = rnd.nextFloat() < 0.75f;

        if (placeObstacle) {
            // одна линия гарантированно свободна
            int type;
            float r = rnd.nextFloat();
            if (r < 0.4f) type = OB_LOW;
            else if (r < 0.75f) type = OB_HIGH;
            else type = OB_FULL;

            for (int l = 0; l < 3; l++) {
                if (l == freeLane) continue;
                if (type == OB_FULL && rnd.nextFloat() < 0.4f) continue; // стену ставим не на все линии
                obstacles.add(new Obstacle(z, l, type));
            }
        }

        // Монетки на свободной линии (иногда дугой в воздухе — их надо брать в прыжке)
        boolean arc = rnd.nextFloat() < 0.35f;
        int coinLane = freeLane;
        for (int k = 0; k < 4; k++) {
            float cz = z - 1.5f + k * 1.0f;
            float fy = arc ? (float) Math.sin((k + 0.5) / 4.0 * Math.PI) * 1.1f : 0.05f;
            coins.add(new Coin(cz, coinLane, fy));
        }
    }

    /** Высота центра монеты над землёй в px. */
    private float coinHeightPx(Coin c) {
        return c.floatY * dp(90f) + dp(14f);
    }

    // ---------- Перспектива ----------

    /** Экранная Y для глубины z (0 = у игрока, FAR = горизонт) и высоты над землёй в px. */
    float screenY(float z, float heightPx) {
        float tt = clamp01(z / FAR);
        float e = ease(tt);
        float base = groundBottomY + (horizonY - groundBottomY) * e;
        return base - heightPx * (1f - 0.85f * e);
    }

    float laneScreenXAt(int objLane, float z) {
        float tt = clamp01(z / FAR);
        float k = 1f - ease(tt); // 1 у игрока, 0 на горизонте
        return cx + (laneScreenX[objLane] - cx) * k;
    }

    private static float clamp01(float v) {
        return v < 0 ? 0 : (v > 1 ? 1 : v);
    }

    /** Нелинейное сжатие перспективы. */
    private static float ease(float t) {
        return t * t * (3f - 2f * t);
    }

    // ---------- Отрисовка ----------

    @Override
    public void draw(Canvas canvas) {
        if (w <= 0 || h <= 0) return;

        float sx = 0, sy = 0;
        if (shakeTime > 0) {
            sx = (rnd.nextFloat() - 0.5f) * dp(10f) * shakeTime;
            sy = (rnd.nextFloat() - 0.5f) * dp(10f) * shakeTime;
        }
        canvas.save();
        canvas.translate(sx, sy);

        drawBackground(canvas);
        drawRoad(canvas);

        // объекты рисуем от дальних к ближним
        drawObjects(canvas);
        drawPlayer(canvas);
        drawParticles(canvas);

        canvas.restore();

        drawHud(canvas);
        if (state == ST_MENU) drawMenu(canvas);
        if (state == ST_DEAD) drawGameOver(canvas);
    }

    private void drawBackground(Canvas canvas) {
        paint.setShader(new LinearGradient(0, 0, 0, horizonY,
                Color.rgb(16, 20, 74), Color.rgb(44, 62, 140), Shader.TileMode.CLAMP));
        canvas.drawRect(-dp(20), -dp(20), w + dp(20), horizonY + dp(2), paint);
        paint.setShader(null);

        // солнце/луна
        paint.setColor(Color.argb(60, 255, 214, 90));
        canvas.drawCircle(cx, horizonY - dp(30f), dp(46f), paint);
        paint.setColor(Color.argb(160, 255, 224, 130));
        canvas.drawCircle(cx, horizonY - dp(30f), dp(30f), paint);

        // земля
        paint.setShader(new LinearGradient(0, horizonY, 0, h,
                Color.rgb(20, 28, 84), Color.rgb(9, 14, 46), Shader.TileMode.CLAMP));
        canvas.drawRect(-dp(20), horizonY, w + dp(20), h + dp(20), paint);
        paint.setShader(null);
    }

    private void drawRoad(Canvas canvas) {
        // полоса дороги
        Path road = new Path();
        float nearHalf = (laneScreenX[2] - laneScreenX[0]) / 2f + dp(46f);
        road.moveTo(cx - nearHalf, groundBottomY + dp(30f));
        road.lineTo(cx + nearHalf, groundBottomY + dp(30f));
        road.lineTo(cx + dp(10f), horizonY);
        road.lineTo(cx - dp(10f), horizonY);
        road.close();
        paint.setColor(Color.rgb(30, 40, 100));
        canvas.drawPath(road, paint);

        // разделительные линии перспективные
        paint.setStyle(Paint.Style.STROKE);
        paint.setStrokeWidth(dp(2.5f));
        paint.setColor(Color.argb(120, 140, 160, 255));
        for (int b = -1; b <= 1; b += 2) {
            float nearEdge = (laneScreenX[1] - laneScreenX[0]) * 0.5f;
            canvas.drawLine(cx + b * nearEdge, groundBottomY + dp(30f),
                    cx + b * dp(5f), horizonY, paint);
        }
        paint.setStyle(Paint.Style.FILL);

        // бегущие полосы на дороге для ощущения скорости
        float stripeSpacing = 4f;
        float offset = worldZ % stripeSpacing;
        for (float zz = -offset; zz < FAR; zz += stripeSpacing) {
            if (zz < 0) continue;
            float tt = clamp01(zz / FAR);
            float k = 1f - ease(tt);
            float y = screenY(zz, 0f);
            float halfW = nearHalf * k;
            paint.setColor(Color.argb((int) (60 * k + 8), 90, 120, 220));
            canvas.drawRect(cx - halfW, y - dp(3f) * k - dp(1f),
                    cx + halfW, y + dp(1f) * k, paint);
        }
    }

    private void drawObjects(Canvas canvas) {
        // собрать всё в один список по убыванию z
        List<Object> all = new ArrayList<>();
        all.addAll(obstacles);
        all.addAll(coins);
        all.sort((a, b) -> Float.compare(objZ(b), objZ(a)));

        for (Object o : all) {
            if (o instanceof Coin) drawCoin(canvas, (Coin) o);
            else drawObstacle(canvas, (Obstacle) o);
        }
    }

    private static float objZ(Object o) {
        return o instanceof Coin ? ((Coin) o).z : ((Obstacle) o).z;
    }

    private void drawCoin(Canvas canvas, Coin c) {
        if (c.taken) return;
        float x = laneScreenXAt(c.lane, c.z);
        float tt = clamp01(c.z / FAR);
        float e = ease(tt);
        float y = screenY(c.z, coinHeightPx(c));
        float scale = 1f - 0.8f * e;
        float r = dp(13f) * scale;
        if (r < 1f) return;

        // блик-ореол
        paint.setColor(Color.argb(60, 255, 200, 60));
        canvas.drawCircle(x, y, r * 1.5f, paint);
        // тело монеты (лёгкая «пульсация» ширины)
        float wob = 0.75f + 0.25f * (float) Math.abs(Math.sin(worldZ * 2f + c.z));
        paint.setColor(Color.rgb(255, 193, 7));
        canvas.save();
        canvas.translate(x, y);
        canvas.scale(wob, 1f);
        canvas.drawCircle(0, 0, r, paint);
        paint.setColor(Color.rgb(255, 236, 150));
        canvas.drawCircle(0, 0, r * 0.55f, paint);
        canvas.restore();
    }

    private void drawObstacle(Canvas canvas, Obstacle o) {
        float x = laneScreenXAt(o.lane, o.z);
        float tt = clamp01(o.z / FAR);
        float scale = 1f - 0.8f * ease(tt);
        float groundY = screenY(o.z, 0f);
        float unit = dp(1f) * scale;
        float laneW = (laneScreenX[1] - laneScreenX[0]) * scale * 0.9f;

        if (o.type == OB_LOW) {
            // красный барьер у земли
            float bw = laneW, bh = dp(34f) * scale;
            RectF r = new RectF(x - bw / 2, groundY - bh, x + bw / 2, groundY);
            paint.setColor(Color.rgb(229, 57, 53));
            canvas.drawRoundRect(r, dp(6f) * scale, dp(6f) * scale, paint);
            paint.setColor(Color.rgb(255, 170, 160));
            canvas.drawRect(r.left + unit * 4, r.top + bh * 0.35f, r.right - unit * 4, r.top + bh * 0.55f, paint);
        } else if (o.type == OB_HIGH) {
            // жёлтая балка сверху: висит на высоте, под ней надо проехать в подкате
            float gap = dp(52f) * scale; // нижний край балки над землёй
            float bw = laneW, top = groundY - gap - dp(40f) * scale;
            RectF r = new RectF(x - bw / 2, top, x + bw / 2, groundY - gap);
            paint.setColor(Color.rgb(255, 179, 0));
            canvas.drawRoundRect(r, dp(6f) * scale, dp(6f) * scale, paint);
            // опоры
            paint.setColor(Color.rgb(120, 120, 140));
            canvas.drawRect(r.left, r.bottom, r.left + unit * 5, groundY, paint);
            canvas.drawRect(r.right - unit * 5, r.bottom, r.right, groundY, paint);
        } else {
            // фиолетовая стена во всю высоту
            float bw = laneW, bh = dp(110f) * scale;
            RectF r = new RectF(x - bw / 2, groundY - bh, x + bw / 2, groundY);
            paint.setColor(Color.rgb(94, 53, 177));
            canvas.drawRoundRect(r, dp(8f) * scale, dp(8f) * scale, paint);
            paint.setColor(Color.argb(120, 255, 255, 255));
            canvas.drawRect(r.left + unit * 6, r.top + unit * 6, r.right - unit * 6, r.top + bh * 0.25f, paint);
        }
    }

    private void drawPlayer(Canvas canvas) {
        float x = cx + (laneFloat - 1f) * (laneScreenX[1] - laneScreenX[0]);
        float feetY = screenY(0f, 0f) - dp(4f); // «земля» у ног игрока совпадает с дорогой
        float y = feetY - playerY;

        // тень
        float shadowScale = Math.max(0.3f, 1f - playerY / dp(220f));
        paint.setColor(Color.argb(90, 0, 0, 0));
        float shRx = dp(26f) * shadowScale, shRy = dp(8f) * shadowScale;
        canvas.drawOval(new RectF(x - shRx, feetY + dp(6f) - shRy, x + shRx, feetY + dp(6f) + shRy), paint);

        float stroke = dp(7f);
        paint.setStyle(Paint.Style.STROKE);
        paint.setStrokeWidth(stroke);
        paint.setStrokeCap(Paint.Cap.ROUND);
        paint.setColor(Color.rgb(240, 245, 255));

        float bodyTop, headCy;
        if (sliding && state == ST_PLAYING) {
            // подкат: тело лежит почти горизонтально
            bodyTop = y - dp(26f);
            headCy = bodyTop - dp(10f);
            float hipX = x - dp(14f);
            canvas.drawLine(hipX, y - dp(8f), x + dp(16f), y - dp(14f), paint); // туловище
            canvas.drawCircle(x + dp(24f), y - dp(18f), dp(10f), paintFill());   // голова
            canvas.drawLine(hipX, y - dp(8f), hipX - dp(12f), y, paint);          // ноги назад
            paint.setStyle(Paint.Style.STROKE);
            paint.setColor(Color.rgb(240, 245, 255));
            canvas.drawLine(hipX, y - dp(8f), hipX - dp(4f), y - dp(20f), paint); // руки
        } else {
            float swing = grounded && state == ST_PLAYING
                    ? (float) Math.sin(runPhase * 2f) : 0.35f;
            bodyTop = y - dp(52f);
            headCy = bodyTop - dp(12f);
            // туловище
            canvas.drawLine(x, bodyTop, x, y - dp(22f), paint);
            // ноги
            canvas.drawLine(x, y - dp(22f), x - dp(12f) * swing - dp(2f), y, paint);
            canvas.drawLine(x, y - dp(22f), x + dp(12f) * swing + dp(2f), y, paint);
            // руки
            canvas.drawLine(x, bodyTop + dp(8f), x + dp(13f) * swing, bodyTop + dp(26f), paint);
            canvas.drawLine(x, bodyTop + dp(8f), x - dp(13f) * swing, bodyTop + dp(26f), paint);
            // голова
            paint.setStyle(Paint.Style.FILL);
            canvas.drawCircle(x, headCy, dp(11f), paint);
        }
        paint.setStyle(Paint.Style.FILL);
    }

    private Paint paintFill() {
        paint.setStyle(Paint.Style.FILL);
        return paint;
    }

    private void drawParticles(Canvas canvas) {
        for (Particle p : particles) {
            int a = (int) (255 * Math.max(0, p.life * 2.2f));
            paint.setColor(Color.argb(Math.min(255, a), 255, 214, 90));
            canvas.drawCircle(p.x, p.y, dp(3.5f) * Math.max(0.3f, p.life * 2f), paint);
        }
    }

    private void drawHud(Canvas canvas) {
        if (state == ST_MENU) return;
        smallText.setTextSize(sp(13f));
        textPaint.setTextSize(sp(26f));
        canvas.drawText(String.valueOf(score), cx, dp(44f), textPaint);
        canvas.drawText("РЕКОРД " + bestScore, cx, dp(66f), smallText);
    }

    private float sp(float v) {
        return TypedValue.applyDimension(TypedValue.COMPLEX_UNIT_SP, v, getResources().getDisplayMetrics());
    }

    private void drawMenu(Canvas canvas) {
        dim(canvas);
        textPaint.setTextSize(sp(40f));
        canvas.drawText("TRIPLE DASH", cx, h * 0.30f, textPaint);
        smallText.setTextSize(sp(16f));
        canvas.drawText("беги, собирай монетки, уворачивайся", cx, h * 0.30f + sp(30f), smallText);

        textPaint.setTextSize(sp(22f));
        canvas.drawText("Нажми, чтобы начать", cx, h * 0.52f, pulseText());

        smallText.setTextSize(sp(14f));
        float ly = h * 0.66f;
        canvas.drawText("← →  смена линии (свайп)", cx, ly, smallText);
        canvas.drawText("↑  прыжок", cx, ly + sp(24f), smallText);
        canvas.drawText("↓  подкат", cx, ly + sp(48f), smallText);
        canvas.drawText("Красный барьер — перепрыгни · Жёлтая балка — подкат · Стена — смени линию",
                cx, h * 0.86f, smallText);
    }

    private void drawGameOver(Canvas canvas) {
        dim(canvas);
        textPaint.setTextSize(sp(36f));
        canvas.drawText("ИГРА ОКОНЧЕНА", cx, h * 0.34f, textPaint);
        textPaint.setTextSize(sp(26f));
        canvas.drawText("Счёт: " + score, cx, h * 0.44f, textPaint);
        canvas.drawText("Рекорд: " + bestScore, cx, h * 0.44f + sp(34f), textPaint);
        textPaint.setTextSize(sp(20f));
        canvas.drawText("Нажми, чтобы снова", cx, h * 0.60f, pulseText());
    }

    private Paint pulseText() {
        float a = 0.6f + 0.4f * (float) Math.abs(Math.sin(System.currentTimeMillis() / 500f));
        textPaint.setAlpha((int) (255 * a));
        // вернём alpha после использования
        textPaint.setAlpha(255);
        return textPaint;
    }

    private void dim(Canvas canvas) {
        paint.setColor(Color.argb(150, 5, 8, 30));
        canvas.drawRect(0, 0, w, h, paint);
    }

    // ---------- Модели ----------

    static final class Obstacle {
        float z;
        final int lane;
        final int type;
        boolean passed; // препятствие уже проехали — проверять больше не нужно

        Obstacle(float z, int lane, int type) {
            this.z = z;
            this.lane = lane;
            this.type = type;
        }
    }

    static final class Coin {
        float z;
        final int lane;
        final float floatY;
        boolean taken;

        Coin(float z, int lane, float floatY) {
            this.z = z;
            this.lane = lane;
            this.floatY = floatY;
        }
    }

    static final class Particle {
        float x, y, vx, vy, life;

        Particle(float x, float y, float vx, float vy, float life) {
            this.x = x;
            this.y = y;
            this.vx = vx;
            this.vy = vy;
            this.life = life;
        }
    }
}

package org.tripledash.game;

import android.app.Activity;
import android.os.Bundle;
import android.view.WindowManager;

/** Единственный экран игры: меню, бег и конец игры рисует GameView. */
public class MainActivity extends Activity {

    private GameView gameView;

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
        gameView = new GameView(this);
        setContentView(gameView);
    }

    @Override
    protected void onPause() {
        super.onPause();
        // на паузе игра не должна «крутиться» в фоне — возвратим в меню/смерть
        if (gameView != null && gameView.state == GameView.ST_PLAYING) {
            gameView.dieQuietly();
        }
    }
}

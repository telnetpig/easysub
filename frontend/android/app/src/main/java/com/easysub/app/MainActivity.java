package com.easysub.app;

import com.getcapacitor.BridgeActivity;
import android.content.res.Configuration;
import android.os.Bundle;
import androidx.core.view.WindowCompat;
import androidx.core.view.WindowInsetsControllerCompat;

public class MainActivity extends BridgeActivity {
    @Override public void onCreate(Bundle savedInstanceState) {
        registerPlugin(EasySubDevicePlugin.class);
        registerPlugin(AppLockPlugin.class);
        super.onCreate(savedInstanceState);
        applySystemBarLayout();
    }

    @Override public void onConfigurationChanged(Configuration newConfig) {
        super.onConfigurationChanged(newConfig);
        applySystemBarLayout();
    }

    // Keep the web content clear of the status and navigation bars (classic
    // decor-fits layout) instead of relying on Capacitor's injected CSS
    // safe-area variables, which arrive as 0 on some OEM ROMs (seen on Xiaomi
    // HyperOS 2.0). The bar areas are painted with the app background color
    // (values / values-night), and the bar icon contrast follows night mode.
    private void applySystemBarLayout() {
        WindowCompat.setDecorFitsSystemWindows(getWindow(), true);
        int barColor = getColor(R.color.systemBarBackground);
        getWindow().setStatusBarColor(barColor);
        getWindow().setNavigationBarColor(barColor);
        boolean night = (getResources().getConfiguration().uiMode & Configuration.UI_MODE_NIGHT_MASK)
            == Configuration.UI_MODE_NIGHT_YES;
        WindowInsetsControllerCompat controller =
            WindowCompat.getInsetsController(getWindow(), getWindow().getDecorView());
        controller.setAppearanceLightStatusBars(!night);
        controller.setAppearanceLightNavigationBars(!night);
    }
}

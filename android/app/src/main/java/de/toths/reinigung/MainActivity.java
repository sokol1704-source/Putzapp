package de.toths.reinigung;

import android.content.Intent;
import android.os.Bundle;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {
    @Override
    public void onCreate(Bundle savedInstanceState) {
        // Holt Android die App aus der Liste der letzten Apps zurück, kommt der alte Widget-Tipp noch einmal mit. Er gilt dann nicht mehr.
        Intent i = getIntent();
        if (i != null && (savedInstanceState != null || (i.getFlags() & Intent.FLAG_ACTIVITY_LAUNCHED_FROM_HISTORY) != 0)) i.removeExtra("was");
        registerPlugin(PrinterPlugin.class);
        registerPlugin(BackupPlugin.class);
        registerPlugin(WidgetPlugin.class);
        super.onCreate(savedInstanceState);
    }
}

package de.toths.reinigung;

import android.appwidget.AppWidgetManager;
import android.content.ComponentName;
import android.content.Context;
import android.content.Intent;
import android.os.Build;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

/** Verbindung zwischen App und Widget: Daten hinein, Tipps auf die Knöpfe heraus. */
@CapacitorPlugin(name = "Widget")
public class WidgetPlugin extends Plugin {
    private JSObject wartend;

    @Override
    public void load() {
        merken(getActivity().getIntent());
        Kurzwahl.anlegen(getContext());
    }

    @Override
    protected void handleOnNewIntent(Intent intent) {
        super.handleOnNewIntent(intent);
        if (merken(intent)) notifyListeners("aktion", new JSObject());
    }

    private synchronized boolean merken(Intent i) {
        if (i == null || !EinsatzWidget.AKTION.equals(i.getAction()) || !i.hasExtra("was")) return false;
        wartend = new JSObject();
        for (String s : new String[] { "was", "objektId", "terminId" }) wartend.put(s, i.getStringExtra(s));
        // Jeder Tipp zählt nur einmal
        i.removeExtra("was");
        return true;
    }

    /** Holt den letzten Tipp aus dem Widget ab. */
    @PluginMethod
    public synchronized void aktion(PluginCall call) {
        call.resolve(wartend == null ? new JSObject() : wartend);
        wartend = null;
    }

    @PluginMethod
    public void update(PluginCall call) {
        getContext().getSharedPreferences(EinsatzWidget.SPEICHER, Context.MODE_PRIVATE).edit().putString("daten", call.getString("daten")).apply();
        EinsatzWidget.aktualisieren(getContext());
        call.resolve();
    }

    @PluginMethod
    public void status(PluginCall call) {
        JSObject r = new JSObject();
        r.put("anzahl", EinsatzWidget.alle(getContext()).length);
        r.put("anheften", Build.VERSION.SDK_INT >= Build.VERSION_CODES.O && AppWidgetManager.getInstance(getContext()).isRequestPinAppWidgetSupported());
        call.resolve(r);
    }

    /** Android fragt nach und legt das Widget auf den Startbildschirm. */
    @PluginMethod
    public void anheften(PluginCall call) {
        boolean ok = Build.VERSION.SDK_INT >= Build.VERSION_CODES.O
            && AppWidgetManager.getInstance(getContext()).requestPinAppWidget(new ComponentName(getContext(), EinsatzWidget.class), null, null);
        JSObject r = new JSObject();
        r.put("ok", ok);
        call.resolve(r);
    }
}

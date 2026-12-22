package de.toths.reinigung;

import android.app.PendingIntent;
import android.appwidget.AppWidgetManager;
import android.appwidget.AppWidgetProvider;
import android.content.ComponentName;
import android.content.Context;
import android.content.Intent;
import android.net.Uri;
import android.os.Bundle;
import android.os.SystemClock;
import android.view.View;
import android.widget.RemoteViews;
import java.util.Date;

/** Widget für den Startbildschirm: der nächste Einsatz mit Start-Knopf, bei laufender Zeitmessung die Uhr. */
public class EinsatzWidget extends AppWidgetProvider {
    static final String SPEICHER = "widget";
    static final String AKTION = "de.toths.reinigung.WIDGET";

    @Override
    public void onUpdate(Context c, AppWidgetManager m, int[] ids) {
        for (int id : ids) m.updateAppWidget(id, zeichnen(c, m.getAppWidgetOptions(id), new Date()));
    }

    @Override
    public void onAppWidgetOptionsChanged(Context c, AppWidgetManager m, int id, Bundle groesse) {
        m.updateAppWidget(id, zeichnen(c, groesse, new Date()));
    }

    static int[] alle(Context c) {
        return AppWidgetManager.getInstance(c).getAppWidgetIds(new ComponentName(c, EinsatzWidget.class));
    }

    static void aktualisieren(Context c) {
        new EinsatzWidget().onUpdate(c, AppWidgetManager.getInstance(c), alle(c));
    }

    static RemoteViews zeichnen(Context c, Bundle groesse, Date jetzt) {
        String json = c.getSharedPreferences(SPEICHER, Context.MODE_PRIVATE).getString("daten", null);
        Einsatzplan e = Einsatzplan.aus(json, jetzt);
        boolean laeuft = e.laeuftSeit > 0;
        boolean haus = !e.objektId.isEmpty();
        // Höhe im Hochformat. Ist wenig Platz, fallen zuerst Adresse und „Danach“ weg.
        int hoehe = groesse == null ? 0 : groesse.getInt(AppWidgetManager.OPTION_APPWIDGET_MAX_HEIGHT, 0);
        if (hoehe == 0) hoehe = 160;

        RemoteViews v = new RemoteViews(c.getPackageName(), R.layout.widget_einsatz);
        v.setTextViewText(R.id.w_kopf, e.kopf);
        v.setTextColor(R.id.w_kopf, e.ueberfaellig ? 0xFFFFB4A6 : 0xFFB4C9C4);
        v.setTextViewText(R.id.w_name, e.name);
        v.setTextViewText(R.id.w_adresse, e.adresse);
        v.setViewVisibility(R.id.w_adresse, !e.adresse.isEmpty() && !e.adresse.equals(e.name) && hoehe >= 185 ? View.VISIBLE : View.GONE);
        v.setTextViewText(R.id.w_danach, e.danach);
        v.setViewVisibility(R.id.w_danach, !e.danach.isEmpty() && hoehe >= 145 ? View.VISIBLE : View.GONE);

        v.setViewVisibility(R.id.w_uhr, laeuft ? View.VISIBLE : View.GONE);
        long basis = laeuft ? SystemClock.elapsedRealtime() - (jetzt.getTime() - e.laeuftSeit) : 0;
        v.setChronometer(R.id.w_uhr, basis, null, laeuft);

        v.setViewVisibility(R.id.w_knoepfe, haus ? View.VISIBLE : View.GONE);
        v.setTextViewText(R.id.w_start, laeuft ? "Fertig" : "Start");
        v.setOnClickPendingIntent(R.id.w_start, app(c, 1, laeuft ? "fertig" : "start", e));
        v.setOnClickPendingIntent(R.id.w_flaeche, app(c, 2, haus && !laeuft ? "haus" : "offen", e));
        v.setViewVisibility(R.id.w_route, haus && !laeuft && !e.adresse.isEmpty() ? View.VISIBLE : View.GONE);
        Uri karte = Uri.parse("https://www.google.com/maps/dir/?api=1&destination=" + Uri.encode(e.adresse));
        v.setOnClickPendingIntent(R.id.w_route, PendingIntent.getActivity(c, 3, new Intent(Intent.ACTION_VIEW, karte).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK),
            PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE));
        return v;
    }

    private static PendingIntent app(Context c, int nr, String was, Einsatzplan e) {
        Intent i = new Intent(c, MainActivity.class)
            .setAction(AKTION)
            .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
            .putExtra("was", was)
            .putExtra("objektId", e.objektId)
            .putExtra("terminId", e.terminId);
        return PendingIntent.getActivity(c, nr, i, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
    }
}

package de.toths.reinigung;

import android.content.Context;
import android.content.Intent;
import androidx.core.content.pm.ShortcutInfoCompat;
import androidx.core.content.pm.ShortcutManagerCompat;
import androidx.core.graphics.drawable.IconCompat;
import java.util.ArrayList;
import java.util.List;

/**
 * Schnellstart: App-Symbol gedrückt halten.
 * Bewusst zur Laufzeit angelegt statt als shortcuts.xml: Feste Einträge starten die App immer neu, offene Eingaben gingen verloren.
 */
final class Kurzwahl {
    private Kurzwahl() {}

    static void anlegen(Context c) {
        try {
            List<ShortcutInfoCompat> liste = new ArrayList<>();
            liste.add(eintrag(c, 0, "einsatz", "Einsatz", "Einsatz erfassen", R.drawable.kurz_einsatz));
            liste.add(eintrag(c, 1, "mangel", "Mangel", "Mangel melden", R.drawable.kurz_mangel));
            liste.add(eintrag(c, 2, "aufgabe", "Aufgabe", "Neue Aufgabe", R.drawable.kurz_aufgabe));
            liste.add(eintrag(c, 3, "zaehler", "Zähler", "Zähler ablesen", R.drawable.kurz_zaehler));
            ShortcutManagerCompat.setDynamicShortcuts(c, liste);
        } catch (RuntimeException e) {
            // Manche Startbildschirme können das nicht. Die App läuft dann ohne Schnellstart.
            android.util.Log.w("Kurzwahl", e);
        }
    }

    // Läuft über denselben Weg wie ein Tipp auf das Widget (WidgetPlugin → widgetAktion in service.js)
    private static ShortcutInfoCompat eintrag(Context c, int rang, String id, String kurz, String lang, int bild) {
        Intent i = new Intent(c, MainActivity.class)
            .setAction(EinsatzWidget.AKTION)
            .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
            .putExtra("was", "neu-" + id);
        return new ShortcutInfoCompat.Builder(c, id)
            .setShortLabel(kurz)
            .setLongLabel(lang)
            .setIcon(IconCompat.createWithResource(c, bild))
            .setRank(rang)
            .setIntent(i)
            .build();
    }
}

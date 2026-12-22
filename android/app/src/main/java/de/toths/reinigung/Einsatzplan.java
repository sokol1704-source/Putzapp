package de.toths.reinigung;

import java.text.ParseException;
import java.text.SimpleDateFormat;
import java.util.ArrayList;
import java.util.Date;
import java.util.List;
import java.util.Locale;
import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

/**
 * Was das Widget anzeigt. Die App liefert nur die nächsten Einsätze mit Datum. „Heute“, „Morgen“ und „Überfällig“
 * werden erst beim Zeichnen berechnet, damit das Widget auch stimmt, wenn die App ein paar Tage nicht offen war.
 */
class Einsatzplan {
    String kopf;
    String name;
    String adresse = "";
    String danach = "";
    String objektId = "";
    String terminId = "";
    long laeuftSeit = 0;
    boolean ueberfaellig = false;

    static Einsatzplan aus(String json, Date jetzt) {
        Einsatzplan e = new Einsatzplan();
        if (json == null) {
            e.kopf = "PURE TOTH";
            e.name = "App einmal öffnen";
            return e;
        }
        try {
            JSONObject daten = new JSONObject(json);
            JSONArray plan = daten.optJSONArray("plan");
            List<JSONObject> liste = new ArrayList<>();
            for (int i = 0; plan != null && i < plan.length(); i++) liste.add(plan.getJSONObject(i));
            JSONObject timer = daten.optJSONObject("timer");
            if (timer != null) {
                e.kopf = "Läuft gerade";
                e.name = timer.getString("name");
                e.objektId = timer.getString("objektId");
                e.laeuftSeit = timer.getLong("start");
                for (int i = liste.size() - 1; i >= 0; i--) if (e.objektId.equals(liste.get(i).getString("objektId"))) liste.remove(i);
                e.danach = danachText(liste, jetzt, "");
                return e;
            }
            if (liste.isEmpty()) {
                e.kopf = "Kein Einsatz im Plan";
                e.name = "Alles erledigt";
                return e;
            }
            JSONObject p = liste.remove(0);
            String uhr = p.optString("uhrzeit");
            e.ueberfaellig = tage(jetzt, p.getString("datum")) < 0;
            e.kopf = wann(jetzt, p.getString("datum")) + (uhr.isEmpty() || e.ueberfaellig ? "" : " · " + uhr + " Uhr");
            e.name = p.getString("name");
            e.adresse = p.optString("adresse");
            e.objektId = p.getString("objektId");
            e.terminId = p.optString("terminId");
            e.danach = danachText(liste, jetzt, p.getString("datum"));
        } catch (JSONException | ParseException x) {
            e = new Einsatzplan();
            e.kopf = "PURE TOTH";
            e.name = "App öffnen";
        }
        return e;
    }

    private static String danachText(List<JSONObject> liste, Date jetzt, String tag) throws JSONException, ParseException {
        List<String> heute = new ArrayList<>();
        for (JSONObject p : liste) if (tage(jetzt, p.getString("datum")) <= 0) heute.add(p.getString("name"));
        if (!heute.isEmpty()) return "Danach heute: " + android.text.TextUtils.join(", ", heute);
        if (liste.isEmpty()) return "";
        JSONObject p = liste.get(0);
        return (tag.equals(p.getString("datum")) ? "Danach" : wann(jetzt, p.getString("datum"))) + ": " + p.getString("name");
    }

    /** Kalendertage von heute bis zum Datum. Gerundet, damit die Zeitumstellung nicht stört. */
    static long tage(Date jetzt, String datum) throws ParseException {
        SimpleDateFormat iso = new SimpleDateFormat("yyyy-MM-dd", Locale.US);
        return Math.round((iso.parse(datum).getTime() - iso.parse(iso.format(jetzt)).getTime()) / 86400000.0);
    }

    static String wann(Date jetzt, String datum) throws ParseException {
        long d = tage(jetzt, datum);
        if (d == 0) return "Heute";
        if (d == 1) return "Morgen";
        if (d < 0) return "Überfällig seit " + -d + (d == -1 ? " Tag" : " Tagen");
        return new SimpleDateFormat("EEEE, d. MMMM", Locale.GERMANY).format(new SimpleDateFormat("yyyy-MM-dd", Locale.US).parse(datum));
    }
}

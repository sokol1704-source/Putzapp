package de.toths.reinigung;

import android.app.Activity;
import android.content.ContentResolver;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.database.Cursor;
import android.net.Uri;
import android.provider.OpenableColumns;
import androidx.activity.result.ActivityResult;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.ActivityCallback;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.io.File;
import java.io.FileInputStream;
import java.io.FileNotFoundException;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;

/**
 * Sicherung außerhalb vom Handy: Einmal wählt man im Android-Dateidialog einen Speicherort
 * (z. B. Google Drive). Die App merkt sich die Berechtigung für genau diese eine Datei
 * und überschreibt sie danach selbstständig. Kein Konto und kein Passwort in der App nötig.
 */
@CapacitorPlugin(name = "Backup")
public class BackupPlugin extends Plugin {

    private static final int RECHTE = Intent.FLAG_GRANT_READ_URI_PERMISSION | Intent.FLAG_GRANT_WRITE_URI_PERMISSION;

    private SharedPreferences prefs() {
        return getContext().getSharedPreferences("sicherungsziel", Context.MODE_PRIVATE);
    }

    private Uri ziel() {
        String s = prefs().getString("uri", null);
        return s == null ? null : Uri.parse(s);
    }

    /** Dateidialog öffnen und den gewählten Speicherort dauerhaft merken. */
    @PluginMethod
    public void choose(PluginCall call) {
        Intent intent = new Intent(Intent.ACTION_CREATE_DOCUMENT);
        intent.addCategory(Intent.CATEGORY_OPENABLE);
        intent.setType("application/json");
        intent.putExtra(Intent.EXTRA_TITLE, call.getString("name", "Sicherung.json"));
        intent.addFlags(RECHTE | Intent.FLAG_GRANT_PERSISTABLE_URI_PERMISSION);
        try {
            startActivityForResult(call, intent, "chosen");
        } catch (Exception e) {
            call.reject("Der Dateidialog lässt sich nicht öffnen");
        }
    }

    @ActivityCallback
    private void chosen(PluginCall call, ActivityResult result) {
        if (call == null) return;
        Uri uri = result.getData() == null ? null : result.getData().getData();
        if (result.getResultCode() != Activity.RESULT_OK || uri == null) {
            call.reject("cancelled");
            return;
        }
        ContentResolver cr = getContext().getContentResolver();
        try {
            cr.takePersistableUriPermission(uri, RECHTE);
        } catch (SecurityException e) {
            call.reject("Dieser Speicherort erlaubt kein automatisches Sichern. Bitte einen anderen wählen, z. B. Google Drive.");
            return;
        }
        Uri alt = ziel();
        if (alt != null && !alt.equals(uri)) freigeben(alt);
        prefs().edit().putString("uri", uri.toString()).apply();
        call.resolve(info(uri));
    }

    /** Aktuelles Ziel, { active: false } wenn keins gewählt ist. */
    @PluginMethod
    public void status(PluginCall call) {
        Uri uri = ziel();
        if (uri == null) {
            JSObject o = new JSObject();
            o.put("active", false);
            call.resolve(o);
        } else {
            call.resolve(info(uri));
        }
    }

    /** Eine Datei aus dem App-Cache an den gewählten Ort kopieren (überschreibt die letzte Sicherung). */
    @PluginMethod
    public void write(PluginCall call) {
        Uri uri = ziel();
        String name = call.getString("file", "");
        if (uri == null) {
            call.reject("Kein Speicherort gewählt");
            return;
        }
        File quelle = new File(getContext().getCacheDir(), new File(name).getName());
        if (!quelle.isFile() || quelle.length() == 0) {
            call.reject("Die Sicherung konnte nicht vorbereitet werden");
            return;
        }
        new Thread(() -> {
            long geschrieben = 0;
            try (InputStream in = new FileInputStream(quelle); OutputStream out = oeffnen(uri)) {
                byte[] puffer = new byte[64 * 1024];
                int n;
                while ((n = in.read(puffer)) > 0) {
                    out.write(puffer, 0, n);
                    geschrieben += n;
                }
                out.flush();
            } catch (SecurityException | FileNotFoundException e) {
                call.reject("Der Speicherort ist nicht mehr erreichbar. Bitte neu wählen.");
                return;
            } catch (Exception e) {
                call.reject("Schreiben fehlgeschlagen: " + e.getMessage());
                return;
            }
            if (geschrieben != quelle.length()) {
                call.reject("Die Sicherung wurde nicht vollständig geschrieben");
                return;
            }
            JSObject o = info(uri);
            o.put("bytes", geschrieben);
            call.resolve(o);
        }).start();
    }

    @PluginMethod
    public void forget(PluginCall call) {
        Uri uri = ziel();
        if (uri != null) freigeben(uri);
        prefs().edit().clear().apply();
        call.resolve();
    }

    // Immer mit Kürzen öffnen: Sonst bliebe bei einer kleineren Sicherung der Rest der alten Datei stehen
    private OutputStream oeffnen(Uri uri) throws IOException {
        ContentResolver cr = getContext().getContentResolver();
        OutputStream out;
        try {
            out = cr.openOutputStream(uri, "wt");
        } catch (IllegalArgumentException | UnsupportedOperationException e) {
            out = cr.openOutputStream(uri, "rwt");
        }
        if (out == null) throw new FileNotFoundException();
        return out;
    }

    private void freigeben(Uri uri) {
        try {
            getContext().getContentResolver().releasePersistableUriPermission(uri, RECHTE);
        } catch (SecurityException ignored) {
            // Berechtigung war schon weg
        }
    }

    private JSObject info(Uri uri) {
        JSObject o = new JSObject();
        o.put("active", true);
        String host = uri.getAuthority() == null ? "" : uri.getAuthority();
        String ort = "Gewählter Speicherort";
        if (host.startsWith("com.google.android.apps.docs")) ort = "Google Drive";
        else if (host.contains("skydrive")) ort = "OneDrive";
        else if (host.contains("dropbox")) ort = "Dropbox";
        else if (host.contains("nextcloud")) ort = "Nextcloud";
        else if (host.startsWith("com.android.externalstorage") || host.startsWith("com.android.providers")) ort = "Handy-Speicher";
        o.put("place", ort);
        o.put("local", ort.equals("Handy-Speicher"));
        try (Cursor c = getContext().getContentResolver().query(uri, new String[] { OpenableColumns.DISPLAY_NAME }, null, null, null)) {
            if (c != null && c.moveToFirst()) o.put("name", c.getString(0));
        } catch (Exception ignored) {
            // Name ist nur zur Anzeige
        }
        return o;
    }
}

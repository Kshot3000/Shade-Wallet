import { copyFile, readFile, writeFile } from "node:fs/promises";

const main = new URL("../android/app/src/main/", import.meta.url);
const activity = new URL("java/dev/kshot/shade/MainActivity.java", main);
const manifest = new URL("AndroidManifest.xml", main);
const activitySource = `package dev.kshot.shade;

import android.os.Bundle;
import com.getcapacitor.BridgeActivity;

public final class MainActivity extends BridgeActivity {
    @Override
    public void onCreate(Bundle savedInstanceState) {
        registerPlugin(ShadeLocationPlugin.class);
        registerPlugin(ShadeWifiPlugin.class);
        registerPlugin(ShadeKeystorePlugin.class);
        super.onCreate(savedInstanceState);
    }
}
`;
await readFile(activity);
let xml = (await readFile(manifest, "utf8")).replace('android:allowBackup="true"', 'android:allowBackup="false"');
for (const permission of ["ACCESS_COARSE_LOCATION", "ACCESS_FINE_LOCATION", "ACCESS_WIFI_STATE", "CHANGE_WIFI_STATE", "USE_BIOMETRIC"]) {
  if (!xml.includes(`android.permission.${permission}"`)) {
    xml = xml.replace("</manifest>", `    <uses-permission android:name="android.permission.${permission}" />\n</manifest>`);
  }
}
await copyFile(new URL("../native/ShadeLocationPlugin.java", import.meta.url), new URL("ShadeLocationPlugin.java", activity));
await copyFile(new URL("../native/ShadeWifiPlugin.java", import.meta.url), new URL("ShadeWifiPlugin.java", activity));
await copyFile(new URL("../native/ShadeKeystorePlugin.java", import.meta.url), new URL("ShadeKeystorePlugin.java", activity));
await writeFile(activity, activitySource);
await writeFile(manifest, xml);

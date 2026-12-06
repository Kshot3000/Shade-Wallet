import { copyFile, readFile, writeFile } from "node:fs/promises";

const main = new URL("../android/app/src/main/", import.meta.url);
const activity = new URL("java/dev/kshot/shade/MainActivity.java", main);
const manifest = new URL("AndroidManifest.xml", main);
const activitySource = `package dev.kshot.shade;

import android.os.Bundle;
import android.view.WindowManager;
import com.getcapacitor.BridgeActivity;

public final class MainActivity extends BridgeActivity {
    @Override
    public void onCreate(Bundle savedInstanceState) {
        getWindow().addFlags(WindowManager.LayoutParams.FLAG_SECURE);
        registerPlugin(ShadePhoneSecurityPlugin.class);
        registerPlugin(ShadeDeviceSignalsPlugin.class);
        registerPlugin(ShadeLocationPlugin.class);
        registerPlugin(ShadeWifiPlugin.class);
        registerPlugin(ShadeKeystorePlugin.class);
        registerPlugin(ShadePasskeysPlugin.class);
        registerPlugin(ShadeNfcPlugin.class);
        super.onCreate(savedInstanceState);
    }
}
`;
await readFile(activity);
let xml = (await readFile(manifest, "utf8")).replace('android:allowBackup="true"', 'android:allowBackup="false"');
for (const permission of ["ACCESS_COARSE_LOCATION", "ACCESS_FINE_LOCATION", "ACCESS_WIFI_STATE", "CHANGE_WIFI_STATE", "USE_BIOMETRIC", "NFC"]) {
  if (!xml.includes(`android.permission.${permission}"`)) {
    xml = xml.replace("</manifest>", `    <uses-permission android:name="android.permission.${permission}" />\n</manifest>`);
  }
}
await copyFile(new URL("../native/ShadeLocationPlugin.java", import.meta.url), new URL("ShadeLocationPlugin.java", activity));
await copyFile(new URL("../native/ShadeWifiPlugin.java", import.meta.url), new URL("ShadeWifiPlugin.java", activity));
await copyFile(new URL("../native/ShadeKeystorePlugin.java", import.meta.url), new URL("ShadeKeystorePlugin.java", activity));
await writeFile(activity, activitySource);
await writeFile(manifest, xml);

const gradle = new URL("../android/app/build.gradle", import.meta.url);
let build = await readFile(gradle, "utf8");
if (!build.includes("androidx.credentials:credentials:")) {
  build += '\ndependencies {\n    implementation "androidx.credentials:credentials:1.5.0"\n    implementation "androidx.credentials:credentials-play-services-auth:1.5.0"\n}\n';
}
await writeFile(gradle, build);
await copyFile(new URL("../native/ShadePasskeysPlugin.java", import.meta.url), new URL("ShadePasskeysPlugin.java", activity));await copyFile(new URL("../native/ShadeNfcPlugin.java", import.meta.url), new URL("ShadeNfcPlugin.java", activity));
await copyFile(new URL("../native/ShadePhoneSecurityPlugin.java", import.meta.url), new URL("ShadePhoneSecurityPlugin.java", activity));
await copyFile(new URL("../native/ShadeDeviceSignalsPlugin.java", import.meta.url), new URL("ShadeDeviceSignalsPlugin.java", activity));

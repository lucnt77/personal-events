import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
const root=new URL("../android/app/src/main/",import.meta.url);
const activity=readFileSync(new URL("java/vn/sosukien/mobile/MainActivity.java",root),"utf8");
test("safe area resizes actual WebView through parent including bars, cutout and keyboard",()=>{
 assert.match(activity,/WindowCompat\.setDecorFitsSystemWindows\(getWindow\(\),false\)/);
 assert.match(activity,/FrameLayout safeRoot=new FrameLayout/);
 assert.match(activity,/safeRoot\.addView\(web,new FrameLayout\.LayoutParams/);
 assert.match(activity,/ViewCompat\.setOnApplyWindowInsetsListener\(safeRoot/);
 assert.match(activity,/WindowInsetsCompat\.Type\.systemBars\(\)[\s\S]+?WindowInsetsCompat\.Type\.displayCutout\(\)[\s\S]+?WindowInsetsCompat\.Type\.ime\(\)/);
 assert.match(activity,/view\.setPadding\(safe\.left,safe\.top,safe\.right,safe\.bottom\)/);
 assert.match(activity,/return WindowInsetsCompat\.CONSUMED/);
 assert.match(activity,/setContentView\(safeRoot\)/);
 assert.match(activity,/ViewCompat\.requestApplyInsets\(safeRoot\)/);
 assert.doesNotMatch(activity,/web\.setOnApplyWindowInsetsListener/);
});
test("update keeps package id, raises Android version, and configures SDK before installing packages",()=>{
 const gradle=readFileSync(new URL("../android/app/build.gradle",import.meta.url),"utf8");
 assert.match(gradle,/applicationId 'vn.sosukien.mobile'/);
 assert.ok(Number(gradle.match(/versionCode (\d+)/)[1])>=391);assert.match(gradle,/versionName '[\d.]+'/);
 const manifest=readFileSync(new URL("AndroidManifest.xml",root),"utf8");
 assert.match(manifest,/android:windowSoftInputMode="adjustResize"/);
 const workflow=readFileSync(new URL("../.github/workflows/android.yml",import.meta.url),"utf8");
 const setup=workflow.indexOf("android-actions/setup-android@v4"), install=workflow.indexOf('sdkmanager "platforms;android-35"');
 assert.ok(setup>=0 && install>setup);
 assert.match(workflow,/Upload.*APK/);
});

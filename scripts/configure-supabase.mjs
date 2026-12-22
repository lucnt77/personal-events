import { writeFile } from "node:fs/promises";
import { validateConfig } from "../dist/cloud.js";
import { DEFAULT_SUPABASE } from "../dist/supabase-config.js";

const url=process.env.SUPABASE_URL?.trim(), key=process.env.SUPABASE_PUBLISHABLE_KEY?.trim();
const target=new URL("../dist/supabase-config.js",import.meta.url);
if (!url && !key) {
  if(DEFAULT_SUPABASE){validateConfig(DEFAULT_SUPABASE.url,DEFAULT_SUPABASE.key);console.log("Using embedded public Supabase config.");}
  else if(process.env.REQUIRE_SUPABASE_CONFIG==="1") { console.error("Missing Supabase configuration. Set SUPABASE_URL and SUPABASE_PUBLISHABLE_KEY in GitHub Repository Variables, or embed them in dist/supabase-config.js.");process.exitCode=1; }
  else console.log("Supabase not configured; manual/local mode.");
} else if (!url || !key) {
  console.error("Both SUPABASE_URL and SUPABASE_PUBLISHABLE_KEY are required.");process.exitCode=1;
} else {
  try {
    const config=validateConfig(url,key);
    await writeFile(target,"// Public browser configuration, generated at deployment.\nexport const DEFAULT_SUPABASE = "+JSON.stringify(config,null,2)+";\n");
    console.log("Embedded public Supabase configuration.");
  } catch(err) {console.error(err.message);process.exitCode=1}
}

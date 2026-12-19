import { parseArgs } from "node:util";
import { upload } from "./feed-client";
async function main() {
  const {
    values,
    positionals: [dir],
  } = parseArgs({
    options: {
      apply: { type: "boolean" },
      config: { type: "string", default: "D:/AutoFeed/upload.json" },
    },
    allowPositionals: true,
  });
  await upload(dir, !!values.apply, values.config);
}
main().catch(() => {
  console.error("Không gửi được. Kiểm tra cấu hình, file xuất và Windows Credential Manager.");
  process.exitCode = 1;
});

import { redirect } from "next/navigation";

// The installable phone app lives in public/field (built by ftth-cad-backend/engine/field_app.py).
export default function FieldApp() {
  redirect("/field/index.html");
}

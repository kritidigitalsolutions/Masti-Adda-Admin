import API from "../../api/axios";

export async function listAdminAudioCategories() {
  const { data } = await API.get("/admin/audio-categories");
  if (!data?.success || !Array.isArray(data.categories)) throw new Error("Audio categories unavailable");
  return data.categories.filter((category) => category.isActive !== false);
}

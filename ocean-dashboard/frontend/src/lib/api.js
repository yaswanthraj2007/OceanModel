/**
 * Upload the three NetCDF files to the backend and return the parsed 3D ocean payload.
 */
export function uploadAndBuild(files, onProgress) {
  return new Promise((resolve, reject) => {
    const form = new FormData();
    form.append("temperature", files.temperature);
    form.append("salinity", files.salinity);
    form.append("currents", files.currents);

    const xhr = new XMLHttpRequest();
    xhr.open("POST", "/api/upload");

    xhr.upload.onprogress = (evt) => {
      if (evt.lengthComputable && typeof onProgress === "function") {
        onProgress(Math.round((evt.loaded / evt.total) * 100));
      }
    };

    xhr.onload = () => {
      let body = null;
      try {
        body = JSON.parse(xhr.responseText);
      } catch {
        // Non-JSON response handled below
      }
      if (xhr.status >= 200 && xhr.status < 300 && body) {
        if (!body.seabed || !body.id) {
          reject(new Error("The backend is running an older version. Restart it and upload again."));
          return;
        }
        onProgress?.(100);
        resolve(body);
        return;
      }
      const message = body?.detail || `Server error (${xhr.status})`;
      reject(new Error(message));
    };

    xhr.onerror = () => {
      reject(new Error("Could not reach the backend server. Make sure it is running on port 8000."));
    };

    xhr.send(form);
  });
}



/** Values at every depth for the full-resolution grid cell nearest to a point. */
export async function fetchPoint(id, { lat, lon }) {
  let res;
  try {
    res = await fetch(`/api/data/${id}/point?lat=${lat}&lon=${lon}`);
  } catch {
    throw new Error("The backend server could not be reached.");
  }
  const body = await res.json().catch(() => null);
  if (res.ok && body) return body;
  const error = new Error(typeof body?.detail === "string" ? body.detail : `Server error (${res.status}).`);
  error.status = res.status;
  throw error;
}

// ---------- history of temperature comparisons (MySQL) ----------

async function history(path = "", options) {
  let res;
  try {
    res = await fetch(`/api/temperature/history${path}`, options);
  } catch {
    throw new Error("The backend server could not be reached.");
  }
  if (res.ok) return res;
  const body = await res.json().catch(() => null);
  throw new Error(typeof body?.detail === "string" ? body.detail : `Server error (${res.status}).`);
}

export const fetchHistory = async () => (await history()).json();
export const fetchHistoryFile = async (type) => (await history(`.${type}`)).blob();
export const saveComparison = (id, depth, places) => history("", {
  method: "POST",
  headers: { "Content-Type": "application/json" },
  body: JSON.stringify({ data_id: id, depth, places: places.map(({ lat, lon }) => ({ lat, lon })) }),
});

import axios from "axios";

const api = axios.create({
  baseURL: process.env.NEXT_PUBLIC_API_URL || "http://localhost:5000/api",
  withCredentials: true,
  timeout: 420000,
});

api.interceptors.response.use(
  (response) => response,
  (error) => {
    const data = error.response?.data;

    if (typeof data?.message === "string" && data.message) {
      error.userMessage = data.message;
    } else if (typeof data?.detail === "string" && data.detail) {
      error.userMessage = data.detail;
    } else if (error.code === "ECONNABORTED") {
      error.userMessage = "The request timed out. Please try again.";
    } else if (!error.response) {
      error.userMessage =
        "Couldn't reach the server. Check your connection and try again.";
    } else {
      error.userMessage = "Something went wrong. Please try again.";
    }

    return Promise.reject(error);
  }
);

export default api;

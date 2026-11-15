import { lazy, Suspense, type ReactNode } from "react";
import { BrowserRouter, Route, Routes } from "react-router-dom";
import { LoadingScreen } from "@/components/LoadingScreen";
import { NotFoundPage } from "@/components/NotFoundPage";
import EditorPage from "@/features/editor/EditorPage";
import { RequireAuth } from "@/features/auth/RequireAuth";
import LoginPage from "@/features/auth/LoginPage";
import RegisterPage from "@/features/auth/RegisterPage";
import SharePage from "@/features/share/SharePage";

const AiPage = lazy(() => import("@/features/ai/AiPage"));

const WorkspacePage = lazy(
  () => import("@/features/workspace/WorkspacePage"),
);

function Protected({ children }: { children: ReactNode }) {
  return <RequireAuth>{children}</RequireAuth>;
}

export function App() {
  return (
    <BrowserRouter>
      <Suspense fallback={<LoadingScreen />}>
        <Routes>
          <Route path="/login" element={<LoginPage />} />
          <Route path="/register" element={<RegisterPage />} />
          <Route path="/s/:token" element={<SharePage />} />

          <Route
            path="/"
            element={
              <Protected>
                <WorkspacePage />
              </Protected>
            }
          />
          <Route
            path="/ai"
            element={
              <Protected>
                <AiPage />
              </Protected>
            }
          />
          <Route
            path="/maps"
            element={
              <Protected>
                <WorkspacePage />
              </Protected>
            }
          />
          <Route
            path="/starred"
            element={
              <Protected>
                <WorkspacePage />
              </Protected>
            }
          />
          <Route
            path="/shared"
            element={
              <Protected>
                <WorkspacePage />
              </Protected>
            }
          />
          <Route
            path="/templates"
            element={
              <Protected>
                <WorkspacePage />
              </Protected>
            }
          />
          <Route
            path="/trash"
            element={
              <Protected>
                <WorkspacePage />
              </Protected>
            }
          />
          <Route
            path="/map/:mapId"
            element={
              <Protected>
                <EditorPage />
              </Protected>
            }
          />

          <Route path="*" element={<NotFoundPage />} />
        </Routes>
      </Suspense>
    </BrowserRouter>
  );
}

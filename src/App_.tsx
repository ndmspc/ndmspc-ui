import useAuth from "./hooks/useAuth.tsx";
import Protected from "./components/pages/Protected.tsx";
import Public from "./components/pages/Public.tsx";

function App() {
    const [isLogin, token, userInfo, logout, isLoading] = useAuth();

    console.log("App render - isLogin:", isLogin, "token:", token, "isLoading:", isLoading);

    return isLogin ? (
        <Protected token={token || ""} userInfo={userInfo} onLogout={logout} />
    ) : (
        <Public />
    );
}

export default App;

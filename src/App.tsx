import './App.css'
import useAuth from "./hooks/useAuth.tsx";
import Protected from "./components/pages/Protected.tsx";
import Public from "./components/pages/Public.tsx";

function App() {
    const [isLogin, token] = useAuth();
    return isLogin ? <Protected token={token} /> : <Public />;
}

export default App

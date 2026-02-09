import UserPanel from "../auth/UserPanel.tsx";
import type {UserInfo} from "../../hooks/useAuth";

type ProtectedProps = {
    token: string;
    userInfo: UserInfo | null;
    onLogout: () => void;
};

const Protected: React.FC<ProtectedProps> = ({userInfo}) => {
    return (
        <div>
            {userInfo && (
                <UserPanel
                    userInfo={userInfo}
                />
            )}
        </div>
    );
};

export default Protected;

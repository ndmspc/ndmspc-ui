import { Canvas } from "@react-three/fiber";
import { Fullscreen, Container, Text } from "@react-three/uikit";
import { Button, Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from "@react-three/uikit-default";
import { PointerEvents } from "@react-three/xr";
import { Environment } from "@react-three/drei";
import type { UserInfo } from "../../hooks/useAuth";
import { useState } from "react";

type UserPanelProps = {
    userInfo: UserInfo;
};

export default function UserPanel({ userInfo }: UserPanelProps) {
    const [open, setOpen] = useState(false);
    const isEmailVerified = userInfo.email_verified === true;

    if (!userInfo) return null;

    return (
        <Canvas
            frameloop="always"
            camera={{ position: [0, 0, 10], fov: 50 }}
            style={{ height: "100dvh" }}
        >
            <Environment preset="studio" />
            <PointerEvents />

            <Fullscreen distanceToCamera={100} backgroundColor="#ffffff">
                <Container positionType="absolute" positionTop={25} positionRight={25}>
                    <Button
                        size="icon"
                        width={50}
                        height={50}
                        borderRadius={999}
                        backgroundColor="#111827"
                        onClick={() => setOpen(true)}
                    >
                        <UserIcon />
                    </Button>
                </Container>

                <Container
                    positionType="absolute"
                    positionTop="20%"
                    positionLeft="15%"
                    flexDirection="column"
                    gap={8}
                >
                    <Text fontSize={52} fontWeight="bold" color="#111827">
                        Welcome to User Panel
                    </Text>

                    <Text fontSize={32} color="#4b5563">
                        Glad to see you here {userInfo.name || "-"}
                    </Text>
                </Container>

                <Dialog open={open} onOpenChange={setOpen}>
                    <DialogContent sm={{ maxWidth: 400 }}>
                        <DialogHeader>
                            <DialogTitle>
                                <Text>User info</Text>
                            </DialogTitle>
                            <DialogDescription>
                                <Text>Information about your profile.</Text>
                            </DialogDescription>
                        </DialogHeader>

                        {!isEmailVerified && (
                            <Container
                                padding={5}
                                borderRadius={12}
                                backgroundColor="#fef3c7"
                                borderWidth={1}
                                borderColor="#cb5f16"
                                flexDirection="column"
                                gap={6}
                            >
                                <Text fontSize={14} fontWeight="bold" color="#92400E">
                                    Email not verified
                                </Text>
                            </Container>
                        )}

                        <Container flexDirection="column" gap={12}>
                            <ProfileRow label="Username" value={userInfo.preferred_username || "User"} />
                            <ProfileRow label="Email" value={userInfo.email || "-"} />
                            <ProfileRow label="Full Name" value={userInfo.name || "-"} />
                            <ProfileRow label="Phone number" value={userInfo.phone_number || "-"} />
                            <ProfileRow label="Birthdate" value={userInfo.birthdate || "-"} />
                        </Container>

                        <Container marginTop={16} flexDirection="row" gap={8}>
                            <Button onClick={() => setOpen(false)}>
                                <Text>Close</Text>
                            </Button>
                        </Container>
                    </DialogContent>
                </Dialog>
            </Fullscreen>
        </Canvas>
    );
}

function UserIcon() {
    return (
        <Container
            width={24}
            height={24}
            flexDirection="column"
            alignItems="center"
            justifyContent="center"
        >
            <Container
                width={12}
                height={12}
                borderRadius={999}
                backgroundColor="#ffffff"
                marginBottom={2}
            />

            <Container
                width={24}
                height={12}
                borderRadius={999}
                backgroundColor="#ffffff"
            />
        </Container>
    );
}

function ProfileRow({ label, value }: { label: string; value: string }) {
    return (
        <Container flexDirection="row" justifyContent="space-between">
            <Text fontSize={14}>{label}</Text>
            <Text fontSize={14} color="#000000">
                {value}
            </Text>
        </Container>
    );
}

// Isolated component tests only: never imported by the application or its proxy.
import { createRoot } from "react-dom/client";
import { ApiProvider } from "../components/ApiProvider";
import { ThemeProvider } from "../components/theme-provider";
import { usePathname } from "next/navigation";
import CompleteSignIn from "../components/CompleteSignIn";
import Student from "../app/student/page";
import NewComplaint from "../app/student/new-complaint/page";
import Detail from "../app/student/complaints/[id]/page";
import Staff from "../app/staff/page";
import Admin from "../app/admin/page";
import Hostels from "../app/admin/hostels/page";
import StaffManagement from "../app/admin/staff/page";
import Settings from "../app/admin/settings/page";
import Notifications from "../app/notifications/page";
import Onboarding from "../app/onboarding/page";
import Accounts from "../app/admin/users/page";
import Institution from "../app/admin/institution/page";
import Storage from "../app/admin/storage/page";
import Activation from "../app/admin/activation/page";
import Rooms from "../app/admin/rooms/page";
import Issues from "../app/admin/issues/page";
import CollegeLogin from "../components/CollegeLogin";
function App() {
  const path=usePathname();
  const pages: Record<string, React.ComponentType>={"/admin/storage":Storage,"/admin/activation":Activation,"/admin/rooms":Rooms,"/admin/issues":Issues,"/login":CollegeLogin,"/onboarding":Onboarding,"/admin/users":Accounts,"/admin/institution":Institution,"/auth/complete":CompleteSignIn,"/student":Student,"/student/new-complaint":NewComplaint,"/staff":Staff,"/admin":Admin,"/admin/hostels":Hostels,"/admin/staff":StaffManagement,"/admin/settings":Settings,"/notifications":Notifications};
  const Page=path.startsWith("/student/complaints/")?Detail:pages[path];
  return <ThemeProvider defaultTheme="dark"><ApiProvider>{Page?<Page/>:<p>Unknown test component</p>}</ApiProvider></ThemeProvider>;
}
createRoot(document.getElementById("root")!).render(<App/>);



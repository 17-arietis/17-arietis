import { requirePageRole } from "../../../lib/session.js";
import { stationSummary } from "../../../lib/station.js";
import { listUsers } from "../../../../server/resources.js";
import StationShell from "../../../components/station/shell/StationShell.jsx";
import MembersTable from "../../../components/station/team/MembersTable.jsx";
import { logoutAction, searchVideos, changeMemberRole } from "../actions.js";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export default async function Page() {
  const user = await requirePageRole("admin");
  const [summary, users] = await Promise.all([
    stationSummary(user),
    listUsers(user),
  ]);
  return (
    <StationShell
      user={user}
      section="users"
      summary={summary}
      onLogout={logoutAction}
      onSearch={searchVideos}
    >
      <div className="page-heading">
        <div>
          <p className="eyebrow">PEOPLE BEHIND THE LIGHT</p>
          <h1>成员管理</h1>
          <p className="heading-description">一起，守护这片小小的星空。</p>
        </div>
      </div>
      <div className="permissions-note">
        <span>✧</span>
        <p>
          游客无法进入站点；普通用户可观看成片；字幕组成员可查看和更新制作项目；管理员可发布作品、管理成员权限。
        </p>
      </div>
      <MembersTable
        users={users}
        currentUserId={user.id}
        onRoleChange={changeMemberRole}
      />
    </StationShell>
  );
}

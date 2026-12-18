import type { Meta, StoryObj } from "@storybook/react-vite";
import { Button } from "./Button";
import { EmptyState } from "./EmptyState";
import { Icon } from "./Icon";

const meta = {
  title: "Status/EmptyState",
  component: EmptyState,
  args: { title: "Chưa có vé nào", description: "Vé hiện ở đây sau lượt 06:00 đầu tiên." },
} satisfies Meta<typeof EmptyState>;

export default meta;
type Story = StoryObj<typeof meta>;

export const WithAction: Story = {
  args: {
    icon: "refresh",
    title: "Chưa đọc hạn mức",
    description: "Hạn mức được đọc ở mỗi lượt 06:00, hoặc ngay bây giờ.",
    action: (
      <Button>
        <Icon name="refresh" />
        Đọc lại hạn mức
      </Button>
    ),
  },
};
export const WithoutAction: Story = {};
export const TitleOnly: Story = { args: { description: undefined, title: "Không tìm thấy khách" } };

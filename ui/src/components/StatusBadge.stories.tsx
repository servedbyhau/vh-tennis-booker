import type { Meta, StoryObj } from "@storybook/react-vite";
import { StatusBadge } from "./StatusBadge";

const meta = {
  title: "Status/StatusBadge",
  component: StatusBadge,
  args: { tone: "success", children: "Sẵn sàng" },
  argTypes: {
    tone: { control: "inline-radio", options: ["success", "warning", "danger", "info", "neutral"] },
  },
} satisfies Meta<typeof StatusBadge>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Success: Story = {};
export const Warning: Story = { args: { tone: "warning", children: "Còn 1 vé" } };
export const Danger: Story = { args: { tone: "danger", children: "Thiếu tài khoản" } };
export const Info: Story = { args: { tone: "info", children: "Đang chạy" } };
export const Neutral: Story = { args: { tone: "neutral", children: "Tắt" } };

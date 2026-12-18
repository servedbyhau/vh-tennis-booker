import type { Meta, StoryObj } from "@storybook/react-vite";
import { Alert } from "./Alert";
import { Button } from "./Button";

const meta = {
  title: "Status/Alert",
  component: Alert,
  args: {
    tone: "danger",
    title: "Máy 2 chưa có tài khoản",
    children: "Không có tài khoản, máy này không đặt được lúc 06:00.",
    action: <Button size="small">Chọn tài khoản</Button>,
  },
  argTypes: {
    tone: { control: "inline-radio", options: ["success", "warning", "danger", "info", "neutral"] },
  },
} satisfies Meta<typeof Alert>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Danger: Story = {};
export const Warning: Story = {
  args: {
    tone: "warning",
    title: "Tài khoản của Máy 1 còn 1 vé",
    children: "Ít hơn 2 khung giờ đã chọn: chỉ đặt được một.",
    action: <Button size="small">Đổi tài khoản</Button>,
  },
};
export const Success: Story = {
  args: { tone: "success", title: "Sẵn sàng cho 06:00", children: undefined, action: undefined },
};
export const Info: Story = {
  args: {
    tone: "info",
    title: "Đang chạy thử trên Máy 2",
    children: "Khoảng một phút, không đặt thật.",
    action: undefined,
  },
};
export const Neutral: Story = {
  args: { tone: "neutral", title: "Tự đặt đang tắt", children: undefined },
};
export const TitleOnly: Story = { args: { children: undefined, action: undefined } };

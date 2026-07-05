
const Header = ({ title, subTitle, action }: HeaderProps) => {
    return (
        <div className="mb-8 flex flex-wrap items-start justify-between gap-4">
            <div>
                <h1 className="text-2xl font-bold text-foreground">
                    {title}
                </h1>

                <p className="text-sm text-muted-foreground mt-1">
                    {subTitle}
                </p>
            </div>
            {action && <div className="shrink-0">{action}</div>}
        </div>
    );
}

export default Header;
